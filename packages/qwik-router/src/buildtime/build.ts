import { addError, addWarning } from '../utils/format';
import { createFileId, getPathnameFromDirPath, isErrorName, isPageExt } from '../utils/fs';
import { ensureSlash } from '../utils/pathname';
import { createRouteTester } from '../ssg/routes';
import { resolveMenu } from './markdown/menu';
import { resolveLayout, resolveRoute } from './routing/resolve-source-file';
import { routeSortCompare } from './routing/sort-routes';
import { getGroups, parseDirName, walkRoutes } from './routing/walk-routes-dir';
import { walkServerPlugins } from './routing/walk-server-plugins';
import { parseRoutePathname } from './routing/parse-pathname';
import type {
  BuildTrieNode,
  BuiltEntry,
  BuiltLayout,
  BuiltMenu,
  BuiltRoute,
  NormalizedPluginOptions,
  RewriteRouteOption,
  RewriteRule,
  RouteSourceFile,
  RoutingContext,
} from './types';

export async function parseRoutesDir(ctx: RoutingContext) {
  try {
    await updateRoutingContext(ctx);
    validateBuild(ctx);
  } catch (e) {
    addError(ctx, e);
  }

  for (const d of ctx.diagnostics) {
    if (d.type === 'error') {
      throw new Error(d.message);
    } else {
      console.warn(d.message);
    }
  }
}

export function updateRoutingContext(ctx: RoutingContext) {
  ctx.activeBuild ||= _updateRoutingContext(ctx).finally(() => {
    ctx.activeBuild = null;
  });
  return ctx.activeBuild;
}

async function _updateRoutingContext(ctx: RoutingContext) {
  const serverPlugins = await walkServerPlugins(ctx.opts);
  const routeTrie = await walkRoutes(ctx.opts.routesDir);

  // Populate _G nodes in the trie for rewrite routes
  if (ctx.opts.rewriteRoutes) {
    applyRewriteRoutes(routeTrie, ctx.opts.rewriteRoutes.filter(isRenameEntry));
  }

  // Derive flat arrays from the trie for backward compat
  const derived = deriveFromTrie(ctx.opts, routeTrie);
  const rules = ctx.opts.rewriteRoutes?.filter(isRewriteRule);
  if (rules?.length) {
    applyDeclaredRewrites(routeTrie, rules, derived.routes);
  }
  ctx.routeTrie = routeTrie;
  ctx.serverPlugins = serverPlugins;
  ctx.layouts = derived.layouts;
  ctx.routes = rewriteRoutes(ctx, derived.routes);
  ctx.entries = derived.entries;
  ctx.serviceWorkers = derived.serviceWorkers;
  ctx.menus = derived.menus;
}

/**
 * Walk the trie and extract flat arrays for layouts, routes, entries, menus, service workers. These
 * are needed by generate-entries, generate-menus, generate-service-worker, vite plugin, etc.
 */
function deriveFromTrie(opts: NormalizedPluginOptions, root: BuildTrieNode) {
  const layouts: BuiltLayout[] = [];
  const routes: BuiltRoute[] = [];
  const entries: BuiltEntry[] = [];
  const serviceWorkers: BuiltEntry[] = [];
  const menus: BuiltMenu[] = [];

  // Collect all source files from the trie
  const allFiles: RouteSourceFile[] = [];
  function collectAllFiles(node: BuildTrieNode) {
    allFiles.push(...node._files);
    for (const child of node.children.values()) {
      collectAllFiles(child);
    }
  }
  collectAllFiles(root);

  // Pass 1: resolve all layouts first (resolveRoute needs the full layouts array)
  for (const file of allFiles) {
    if (file.type === 'layout') {
      layouts.push(resolveLayout(opts, file));
    }
  }

  // Pass 2: resolve routes, entries, menus, service workers
  for (const file of allFiles) {
    switch (file.type) {
      case 'route':
        routes.push(resolveRoute(opts, layouts, file));
        break;
      case 'entry':
        entries.push(resolveEntry(opts, file));
        break;
      case 'service-worker':
        serviceWorkers.push(resolveServiceWorkerEntry(opts, file));
        break;
      case 'menu':
        menus.push(resolveMenu(opts, file));
        break;
    }
  }

  // Ensure unique IDs
  let inc = 0;
  const ids = new Set<string>();
  const uniqueIds = (items: { id: string }[]) => {
    for (const item of items) {
      let id = item.id;
      while (ids.has(id)) {
        id = `${item.id}_${inc++}`;
      }
      item.id = id;
      ids.add(id);
    }
  };

  uniqueIds(layouts);
  uniqueIds(routes);
  uniqueIds(entries);
  uniqueIds(serviceWorkers);

  layouts.sort((a, b) => (a.id < b.id ? -1 : 1));
  entries.sort((a, b) => (a.chunkFileName < b.chunkFileName ? -1 : 1));
  serviceWorkers.sort((a, b) => (a.chunkFileName < b.chunkFileName ? -1 : 1));
  menus.sort((a, b) => (a.pathname < b.pathname ? -1 : 1));

  return { layouts, routes, entries, serviceWorkers, menus };
}

function resolveEntry(opts: NormalizedPluginOptions, sourceFile: RouteSourceFile): BuiltEntry {
  const pathname = getPathnameFromDirPath(opts, sourceFile.dirPath);
  const chunkFileName = pathname.slice(opts.basePathname.length);

  return {
    id: createFileId(opts.routesDir, sourceFile.filePath, 'Route'),
    filePath: sourceFile.filePath,
    chunkFileName,
    ...parseRoutePathname(opts.basePathname, pathname),
  };
}

function resolveServiceWorkerEntry(
  opts: NormalizedPluginOptions,
  sourceFile: RouteSourceFile
): BuiltEntry {
  const dirPathname = getPathnameFromDirPath(opts, sourceFile.dirPath);
  const pathname = dirPathname + sourceFile.extlessName + '.js';
  const chunkFileName = pathname.slice(opts.basePathname.length);

  return {
    id: createFileId(opts.routesDir, sourceFile.filePath, 'ServiceWorker'),
    filePath: sourceFile.filePath,
    chunkFileName,
    ...parseRoutePathname(opts.basePathname, pathname),
  };
}

/**
 * Create rewritten route copies for each rewrite config. For backward compat: produces BuiltRoute
 * entries with translated pathnames. At runtime, codegen emits /G nodes in the trie instead.
 */
function rewriteRoutes(ctx: RoutingContext, routes: BuiltRoute[]) {
  if (!ctx.opts.rewriteRoutes) {
    return routes;
  }

  const translatedRoutes: BuiltRoute[] = [];

  let segmentsToTranslate = ctx.opts.rewriteRoutes.flatMap((rewriteConfig) => {
    return isRewriteRule(rewriteConfig) ? [] : Object.keys(rewriteConfig.paths || {});
  });

  segmentsToTranslate = Array.from(new Set(segmentsToTranslate));

  routes.forEach((route) => {
    translatedRoutes.push(route);

    const currentRouteSegments = route.pathname.split('/');
    const foundSegmentToTranslate = currentRouteSegments.some((segment) =>
      segmentsToTranslate.includes(segment)
    );

    if (foundSegmentToTranslate || route.pathname === '/') {
      ctx.opts.rewriteRoutes.forEach((config, configIndex) => {
        if (isRewriteRule(config) || (route.pathname === '/' && !config.prefix)) {
          return;
        }
        const routeToPush = translateRoute(route, config, configIndex);

        if (
          !translatedRoutes.some(
            (item) =>
              item.pathname === routeToPush.pathname && item.routeName === routeToPush.routeName
          )
        ) {
          translatedRoutes.push(routeToPush);
        }
      });
    }
  });

  return translatedRoutes.sort(routeSortCompare);
}

function translateRoute(
  route: BuiltRoute,
  config: RewriteRouteOption,
  configIndex: number
): BuiltRoute {
  const replacePath = (part: string) => (config.paths || {})[part] ?? part;

  const pathnamePrefix = config.prefix ? '/' + config.prefix : '';
  const routeNamePrefix = config.prefix ? ensureSlash(config.prefix) : '';
  const idSuffix = config.prefix?.toUpperCase().replace(/-/g, '');
  const patternInfix = config.prefix ? [config.prefix] : [];

  const splittedPathName = route.pathname.split('/');
  const translatedPathParts = splittedPathName.map(replacePath);

  const splittedRouteName = route.routeName.split('/');
  const translatedRouteParts = splittedRouteName.map(replacePath);

  const splittedPattern = route.pattern.toString().split('\\/');
  const [translatedPatternFirst, ...translatedPatternOthers] = splittedPattern.map(replacePath);
  const translatedPatternParts = [
    translatedPatternFirst,
    ...patternInfix,
    ...translatedPatternOthers,
  ];
  const translatedPatternString = translatedPatternParts.join('\\/');
  const translatedRegExp = translatedPatternString.substring(
    1,
    route.pathname === '/' ? translatedPatternString.length - 1 : translatedPatternString.length - 2
  );

  const translatedSegments = route.segments.map((segment) =>
    segment.map((item) => ({ ...item, content: replacePath(item.content) }))
  );

  if (config.prefix) {
    translatedSegments.splice(0, 0, [
      {
        content: config.prefix,
        dynamic: false,
        rest: false,
      },
    ]);
  }

  const translatedPath = translatedPathParts.join('/');
  const translatedRoute = translatedRouteParts.join('/');

  return {
    ...route,
    id: route.id + (idSuffix || configIndex),
    pathname: pathnamePrefix + translatedPath,
    routeName: routeNamePrefix + (translatedRoute !== '/' ? translatedRoute : ''),
    pattern: new RegExp(translatedRegExp),
    segments: translatedSegments,
  };
}

/**
 * Walk the trie and create _G (rewrite) nodes for each rewriteRoutes config.
 *
 * For each route in the trie, if any of its path segments are translatable (listed in a rewrite
 * config's `paths`), we create a parallel trie path with the translated segment names and set `_G`
 * on the leaf to point back to the original route's trie key path.
 *
 * The `_G` value is a `/`-separated string of trie keys (skipping group nodes), which the runtime
 * resolver uses to walk the trie and find the target route's loaders and layouts.
 */
function applyRewriteRoutes(root: BuildTrieNode, rewriteConfigs: RewriteRouteOption[]) {
  interface TriePathStep {
    key: string;
    paramName?: string;
    prefix?: string;
    suffix?: string;
  }

  // Collect all routable paths: array of [steps, node] where steps are the non-group trie keys
  // from root to the node, including wildcard metadata.
  const routables: { steps: TriePathStep[]; node: BuildTrieNode }[] = [];

  function walk(node: BuildTrieNode, steps: TriePathStep[]) {
    // error.tsx / 404.tsx (and their @layout/! variants) are boundaries, not navigable routes.
    const hasRoute = node._files.some((f) => f.type === 'route' && !isErrorName(f.extlessName));
    if (hasRoute) {
      routables.push({ steps: [...steps], node });
    }
    for (const [key, child] of node.children) {
      const isGroup = key.startsWith('(') && key.endsWith(')');
      if (isGroup) {
        // Groups are pathless — skip in key path but continue walking
        walk(child, steps);
      } else {
        walk(child, [
          ...steps,
          {
            key,
            paramName: child._P,
            prefix: child._0,
            suffix: child._9,
          },
        ]);
      }
    }
  }

  walk(root, []);

  for (const config of rewriteConfigs) {
    const translations = config.paths || {};
    const translatable = new Set(Object.keys(translations).map((k) => k.toLowerCase()));
    const isExcluded = config.exclude?.length
      ? createRouteTester('/', config.exclude, undefined)
      : undefined;

    for (const { steps } of routables) {
      const originalKeyPath = steps.map((s) => s.key).join('/');
      if (isExcluded?.('/' + originalKeyPath)) {
        continue;
      }
      // Check if any segment is translatable or if there's a prefix
      const hasTranslatable = steps.some((s) => translatable.has(s.key));
      if (!hasTranslatable && !config.prefix) {
        continue;
      }
      // Root index (steps.length === 0) only gets a rewrite when there's a prefix
      if (steps.length === 0 && !config.prefix) {
        continue;
      }

      // Build translated steps
      const translatedSteps: TriePathStep[] = [];

      if (config.prefix) {
        translatedSteps.push({ key: config.prefix.toLowerCase() });
      }

      for (const step of steps) {
        const translated = translations[step.key];
        translatedSteps.push({
          ...step,
          key: translated ? translated.toLowerCase() : step.key,
        });
      }

      // Skip if translated path equals original (no actual translation)
      const translatedKeyPath = translatedSteps.map((s) => s.key).join('/');
      if (translatedKeyPath === originalKeyPath) {
        continue;
      }

      // Create trie nodes for the translated path
      let current = root;
      for (const step of translatedSteps) {
        let child = current.children.get(step.key);
        if (!child) {
          child = {
            _files: [],
            children: new Map(),
          };
          if (step.paramName) {
            child._P = step.paramName;
          }
          if (step.prefix) {
            child._0 = step.prefix;
          }
          if (step.suffix) {
            child._9 = step.suffix;
          }
          current.children.set(step.key, child);
        }
        current = child;
      }

      // Set _G on the leaf to point to the original route
      current._G = originalKeyPath;
    }
  }
}

/** `{ source, destination }` entries of `rewriteRoutes`; the others rename path segments. */
const isRewriteRule = (entry: RewriteRouteOption | RewriteRule): entry is RewriteRule =>
  'source' in entry;
const isRenameEntry = (entry: RewriteRouteOption | RewriteRule): entry is RewriteRouteOption =>
  !isRewriteRule(entry);

const splitPath = (path: string) => path.split('/').filter((s) => s.length > 0);

/** Every child at a trie key, looking inside pathless groups as the runtime matcher does. */
function findTrieChildren(node: BuildTrieNode, key: string): BuildTrieNode[] {
  const child = node.children.get(key);
  const found = child ? [child] : [];
  for (const group of getGroups(node)) {
    found.push(...findTrieChildren(group, key));
  }
  return found;
}

/** The page file of a trie node, also when it sits in a pathless group (`(common)/index.tsx`). */
function findPageFile(node: BuildTrieNode): RouteSourceFile | undefined {
  const file = node._files.find((f) => f.type === 'route' && !isErrorName(f.extlessName));
  if (file) {
    return file;
  }
  for (const group of getGroups(node)) {
    const found = findPageFile(group);
    if (found) {
      return found;
    }
  }
}

/** The nodes at a path that have a page or a rewrite, in the order the runtime matcher finds them. */
function findPageNodes(
  node: BuildTrieNode,
  steps: Partial<ReturnType<typeof parseDirName>>[]
): BuildTrieNode[] {
  if (!steps.length) {
    return findPageFile(node) || node._G != null ? [node] : [];
  }
  const [step, ...rest] = steps;
  return findTrieChildren(node, step.key!)
    .filter((c) => !step.paramName || (c._0 === step.prefix && c._9 === step.suffix))
    .flatMap((c) => findPageNodes(c, rest));
}

/** One way to walk a destination; `rank` has a 0 per static segment and a 1 per param. */
type DestinationBranch = {
  node: BuildTrieNode;
  keys: string[];
  literals: Record<string, string>;
  rank: string;
};

/**
 * Add each declared rewrite's `source` to the trie, with `_G` pointing at its `destination` page
 * (the same re-walk `rewriteRoutes` uses) and `_X` marking it as declared.
 */
function applyDeclaredRewrites(root: BuildTrieNode, rules: RewriteRule[], routes: BuiltRoute[]) {
  const checks: (() => void)[] = [];
  for (const { source, destination } of rules) {
    const fail = (why: string): never => {
      throw new Error(`rewriteRoutes: "${source}" -> "${destination}": ${why}`);
    };
    const sourceSteps = splitPath(source).map(parseDirName);
    const sourceNames = sourceSteps.flatMap((step) => step.paramName ?? []);
    const sourceParams = new Set(sourceNames);
    if (sourceParams.size < sourceNames.length) {
      fail('a param name repeats in the source');
    }

    // A static segment follows the route's own folder; elsewhere it is the value of the param there.
    // (group) folders can share a path, so follow every branch and keep the one the matcher prefers.
    let branches: DestinationBranch[] = [{ node: root, keys: [], literals: {}, rank: '' }];
    for (const segment of splitPath(destination)) {
      const step = parseDirName(segment);
      const { key, paramName } = step;
      if (paramName && !sourceParams.has(paramName)) {
        fail(`"${segment}" is not in the source`);
      }
      const next: DestinationBranch[] = [];
      let mismatch: string | undefined;
      for (const { node, keys, literals, rank } of branches) {
        for (const child of findTrieChildren(node, key!)) {
          if (
            paramName &&
            (child._P !== paramName || child._0 !== step.prefix || child._9 !== step.suffix)
          ) {
            mismatch = `the route has a different param where it says "${segment}"`;
            continue;
          }
          next.push({
            node: child,
            keys: [...keys, key!],
            literals,
            rank: rank + (paramName ? 1 : 0),
          });
        }
        if (paramName) {
          continue;
        }
        // A literal for a `[...rest]` param (`_A`) is not supported for now: it fails the build.
        for (const child of findTrieChildren(node, '_W')) {
          // The param's own prefix and suffix (`[id].html`) are not part of its value.
          const prefix = child._0 ?? '';
          const suffix = child._9 ?? '';
          if (
            segment.length <= prefix.length + suffix.length ||
            !segment.toLowerCase().startsWith(prefix.toLowerCase()) ||
            !segment.toLowerCase().endsWith(suffix.toLowerCase())
          ) {
            mismatch = `"${segment}" does not fit the route's "${prefix}[${child._P}]${suffix}"`;
            continue;
          }
          const value = segment.slice(prefix.length, segment.length - suffix.length);
          next.push({
            node: child,
            keys: [...keys, '_W'],
            literals: { ...literals, [child._P!]: value },
            rank: rank + 1,
          });
        }
      }
      if (!next.length) {
        fail(mismatch ?? `no route has "${segment}" there`);
      }
      branches = next;
    }
    const [target] = branches
      .filter((branch) => findPageFile(branch.node))
      .sort((a, b) => (a.rank === b.rank ? 0 : a.rank < b.rank ? -1 : 1));
    const page = target && findPageFile(target.node);
    const route = page && routes.find((r) => r.filePath === page.filePath);
    if (!route || !isPageExt(route.ext)) {
      fail('the destination is not a page route');
    }
    const { keys, literals } = target;
    // `_G` holds only keys, so at runtime the first page on them renders. Checked once all the
    // sources are in, since a later one can come first.
    checks.push(() => {
      const steps = keys.map((key) => ({ key }));
      if (findPageNodes(root, steps)[0] !== target.node) {
        fail('another route comes first on that path; rename a route folder');
      }
    });
    if (findPageNodes(root, sourceSteps).length) {
      fail('the source already has a page');
    }

    // The source joins the routes that share its path, pathless groups included, so the matcher
    // finds one node per segment. A param keeps the name that route gives it, mapped to the rule's.
    const aliases: Record<string, string> = {};
    const walked = new Set<string>();
    let current = root;
    for (const step of sourceSteps) {
      const key = step.key ?? fail('a source cannot have a (group)');
      let child: BuildTrieNode | undefined = findTrieChildren(current, key)[0];
      if (!child) {
        child = {
          _files: [],
          children: new Map(),
          _P: step.paramName,
          _0: step.prefix,
          _9: step.suffix,
        };
        current.children.set(key, child);
      } else if (child._0 !== step.prefix || child._9 !== step.suffix) {
        fail(`a route has a different param at "${step.paramName}"`);
      } else if (step.paramName && child._P !== step.paramName) {
        aliases[child._P!] = step.paramName;
      }
      // Params are keyed by trie names, so a repeat overwrites one.
      if (child._P) {
        if (walked.has(child._P)) {
          fail(`the routes name two params "[${child._P}]" on this path; rename a route folder`);
        }
        walked.add(child._P);
      }
      current = child;
    }
    current._G = keys.join('/');
    current._X = {
      n: route!.routeName,
      ...(Object.keys(literals).length ? { p: literals } : {}),
      ...(Object.keys(aliases).length ? { a: aliases } : {}),
    };
  }
  checks.forEach((check) => check());
}

function validateBuild(ctx: RoutingContext) {
  const pathnames = Array.from(new Set(ctx.routes.map((r) => r.pathname))).sort();

  for (const pathname of pathnames) {
    const foundRoutes = ctx.routes.filter((r) => r.pathname === pathname);
    if (foundRoutes.length > 1) {
      addError(
        ctx,
        `More than one route has been found for pathname "${pathname}". Please narrow it down to only one of these:\n${foundRoutes
          .map((r) => `  - ${r.filePath}`)
          .join('\n')}`
      );
    }
  }

  ctx.layouts
    .filter((l) => l.layoutType === 'top')
    .forEach((l) => {
      addWarning(
        ctx,
        `The "top" layout feature, which is used by "${l.filePath}" has been deprecated and will be removed from future versions. In most cases the "group" layout feature can be used in its place: https://qwik.dev/docs/advanced/routing/`
      );
    });
}
