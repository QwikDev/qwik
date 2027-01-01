import type { CodeSplittingOptions, ChunkingContext, ModuleInfo } from 'rolldown';
import type { DevEnvironment, HotUpdateOptions, Plugin, Rolldown, ViteDevServer } from 'vite';
import { hashCode } from '../../../qwik/src/core/shared/utils/hash_code';
import {
  CORE_MODULE,
  CORE_SEGMENT_MODULE,
  generateManifestFromBundles,
  getValidManifest,
  QWIK_LOADER_MODULE,
  QWIK_PRELOADER_MODULE,
} from '../manifest';
import type {
  DecoratorOptions,
  Diagnostic,
  EntryStrategy,
  GlobalInjections,
  Optimizer,
  OptimizerOptions,
  OptimizerSystem,
  QwikManifest,
  SegmentAnalysis,
  ServerQwikManifest,
  SmartEntryStrategy,
  TransformModule,
  TransformModuleInput,
  TransformModulesOptions,
  TransformOutput,
} from '../types';
import { convertManifestToBundleGraph, type BundleGraphAdder } from './bundle-graph';
import { createLinter, type QwikLinter } from './eslint-plugin';
import {
  createServerOnlyImportError,
  isServerOnlyModule,
  mightContainServerOnlyImport,
} from './server-only-modules';
import { isVirtualId, isWin, parseId, sanitizeChunkGroupName } from './vite-utils';
import MagicString from 'magic-string';
import {
  createDevWorkerQrlChunkResolver,
  rewriteWorkerQrlChunkPlaceholders,
} from './worker-qrl-chunks';

const REG_CTX_NAME = ['server'];

const SERVER_STRIP_EXPORTS = [
  'onGet',
  'onPost',
  'onPut',
  'onRequest',
  'onDelete',
  'onHead',
  'onOptions',
  'onPatch',
  'onStaticGenerate',
];

const SERVER_STRIP_CTX_NAME = [
  'useServer',
  'route',
  'server',
  'action$',
  'loader$',
  'zod$',
  'validator$',
  'globalAction$',
];
const CLIENT_STRIP_CTX_NAME = [
  'useClient',
  'useBrowser',
  'useVisibleTask',
  'client',
  'browser',
  'event$',
];
const REMOVED_ENTRY_STRATEGIES: Record<string, string> = { component: 'smart', hook: 'segment' };

type ViteResolveIdOptions = NonNullable<Parameters<Extract<Plugin['resolveId'], Function>>[2]>;
type QwikResolveIdOptions = Partial<ViteResolveIdOptions> & {
  scan?: boolean;
};

/**
 * Use `__EXPERIMENTAL__.x` to check if feature `x` is enabled. It will be replaced with `true` or
 * `false` via an exact string replacement.
 *
 * Add experimental features to this enum definition.
 *
 * @public
 */
export enum ExperimentalFeatures {
  /** Enable the Each keyed-list primitive */
  each = 'each',
  /** Enable the Show conditional primitive */
  show = 'show',
  /** Enable the Pending fallback primitive */
  pendingBoundary = 'pendingBoundary',
  /** Enable the Catch primitive */
  catchBoundary = 'catchBoundary',
  /** Enable the Valibot form validation */
  valibot = 'valibot',
  /** Disable SPA navigation handler in Qwik Router */
  noSPA = 'noSPA',
  /** Enable the ability to use the Qwik Insights vite plugin and `<Insights/>` component */
  insights = 'insights',
  /** Stream route loaders by default; `blocking: true` makes one block */
  streamedLoaders = 'streamedLoaders',
  /** Serialize container state as a byte stream instead of JSON */
  binaryState = 'binaryState',
}

export interface QwikPackages {
  id: string;
  path: string;
}

/** `QWIK_OPTIMIZER=ts|rust` overrides the option so a project can be tested on the other optimizer. */
const resolveTsOptimizerChoice = (tsOptimizer: boolean | undefined): boolean => {
  const override = typeof process === 'object' ? process.env?.QWIK_OPTIMIZER : undefined;
  if (override === undefined || override === '') {
    return !!tsOptimizer;
  }
  if (override === 'ts' || override === 'rust') {
    return override === 'ts';
  }
  throw new Error(`QWIK_OPTIMIZER must be "ts" or "rust", got "${override}"`);
};

export function createQwikPlugin(optimizerOptions: OptimizerOptions = {}) {
  const id = `${Math.round(Math.random() * 899) + 100}`;

  const clientResults = new Map<string, TransformOutput>();
  const clientTransformedOutputs = new Map<string, [TransformModule, string]>();

  const serverTransformedOutputs = new Map<string, [TransformModule, string]>();
  const parentIds = new Map<string, string>();
  const segmentCallbacks = new Set<(parentId: string, segment: SegmentAnalysis) => void>();
  const eagerModuleTests = new Set<(id: string) => boolean>();

  let internalOptimizer: Optimizer | null = null;
  let linter: QwikLinter | undefined = undefined;
  let diagnosticsCallback: (
    d: Diagnostic[],
    optimizer: Optimizer,
    srcDir: string
  ) => void = () => {};

  const opts: NormalizedQwikPluginOptions = {
    csr: false,
    target: 'client',
    buildMode: 'development',
    debug: false,
    rootDir: undefined as any,
    tsconfigFileNames: ['./tsconfig.json'],
    input: undefined as any,
    outDir: undefined as any,
    resolveQwikBuild: true,
    entryStrategy: undefined as any,
    srcDir: undefined as any,
    ssrOutDir: undefined as any,
    clientOutDir: undefined as any,
    sourcemap: !!optimizerOptions.sourcemap,
    manifestInput: null,
    manifestInputPath: null,
    manifestOutput: null,
    transformedModuleOutput: null,
    scope: null,
    devTools: {
      imageDevTools: true,
      clickToSource: ['Alt'],
      hmr: true,
    },
    inlineStylesUpToBytes: 20000,
    lint: false,
    experimental: undefined,
  };

  let lazyNormalizePath: (id: string) => string;
  let maybeFs: typeof import('fs') | undefined | null;
  const init = async () => {
    if (!internalOptimizer) {
      const loadOptimizerModule = async () => {
        if (optimizerOptions._optimizer) {
          return optimizerOptions._optimizer as typeof import('@qwik.dev/optimizer');
        }
        if (resolveTsOptimizerChoice(optimizerOptions.tsOptimizer)) {
          return (await import('@qwik.dev/ts-optimizer')) as unknown as typeof import('@qwik.dev/optimizer');
        }
        return import('@qwik.dev/optimizer');
      };
      const createOptimizer = (await loadOptimizerModule()).createOptimizer;
      internalOptimizer = await createOptimizer(optimizerOptions);
      lazyNormalizePath = makeNormalizePath(internalOptimizer.sys);
      if (
        internalOptimizer.sys.env !== 'browsermain' &&
        internalOptimizer.sys.env !== 'webworker'
      ) {
        try {
          // only try once, don't spam the console
          if (maybeFs === undefined) {
            maybeFs = await internalOptimizer.sys.dynamicImport('node:fs');
          }
        } catch {
          // eslint-disable-next-line no-console
          console.log('node:fs not available, disabling automatic manifest reading');
          maybeFs = null;
        }
      }
    }
  };

  const getOptimizer = () => {
    if (!internalOptimizer) {
      throw new Error(`Qwik plugin has not been initialized`);
    }
    return internalOptimizer;
  };

  const getSys = () => {
    const optimizer = getOptimizer();
    return optimizer.sys;
  };

  const getPath = () => {
    const optimizer = getOptimizer();
    return optimizer.sys.path;
  };

  let devServer: ViteDevServer | undefined;
  const configureServer = (server: ViteDevServer) => {
    devServer = server;
  };

  /** Note that as a side-effect this updates the internal plugin `opts` */
  const normalizeOptions = async (
    inputOpts?: QwikPluginOptions
  ): Promise<NormalizedQwikPluginOptions> => {
    const updatedOpts: QwikPluginOptions = Object.assign({}, inputOpts);

    const optimizer = getOptimizer();
    const path = optimizer.sys.path;
    const resolvePath = (...paths: string[]) => normalizePath(path.resolve(...paths));

    opts.debug = !!updatedOpts.debug;

    if (updatedOpts.devTools) {
      opts.devTools = {
        ...opts.devTools,
        ...updatedOpts.devTools,
      };
    }
    if (
      updatedOpts.target === 'ssr' ||
      updatedOpts.target === 'client' ||
      updatedOpts.target === 'lib' ||
      updatedOpts.target === 'test'
    ) {
      opts.target = updatedOpts.target;
    } else {
      opts.target ||= 'client';
    }

    if (opts.target === 'lib') {
      opts.buildMode = 'development';
    } else if (updatedOpts.buildMode === 'production' || updatedOpts.buildMode === 'development') {
      opts.buildMode = updatedOpts.buildMode;
    } else {
      opts.buildMode ||= 'development';
    }

    opts.csr = !!updatedOpts.csr;

    if (updatedOpts.entryStrategy && typeof updatedOpts.entryStrategy === 'object') {
      const removed: string = updatedOpts.entryStrategy.type;
      const replacement = REMOVED_ENTRY_STRATEGIES[removed];
      if (replacement) {
        throw new Error(
          `The "${removed}" entry strategy was removed. Use "${replacement}" instead.`
        );
      }
      opts.entryStrategy = { ...updatedOpts.entryStrategy };
    }
    if (!opts.entryStrategy) {
      if (opts.target === 'ssr' || opts.target === 'test') {
        opts.entryStrategy = { type: 'hoist' };
      } else if (opts.target === 'lib') {
        opts.entryStrategy = { type: 'inline' };
      } else {
        if (opts.buildMode === 'production') {
          opts.entryStrategy = { type: 'smart' };
        } else {
          opts.entryStrategy = { type: 'segment' };
        }
      }
    }

    if (typeof updatedOpts.rootDir === 'string') {
      opts.rootDir = updatedOpts.rootDir;
    }
    if (typeof opts.rootDir !== 'string') {
      opts.rootDir ||= optimizer.sys.cwd();
    }
    opts.rootDir = resolvePath(optimizer.sys.cwd(), opts.rootDir);
    let srcDir = resolvePath(opts.rootDir, SRC_DIR_DEFAULT);
    if (typeof updatedOpts.srcDir === 'string') {
      opts.srcDir = resolvePath(opts.rootDir, updatedOpts.srcDir);
      srcDir = opts.srcDir;
    } else {
      opts.srcDir ||= srcDir;
    }
    opts.srcDir = resolvePath(opts.rootDir, opts.srcDir);

    if (Array.isArray(updatedOpts.tsconfigFileNames) && updatedOpts.tsconfigFileNames.length > 0) {
      opts.tsconfigFileNames = updatedOpts.tsconfigFileNames;
    }

    if (!opts.csr && !updatedOpts.input && !opts.input) {
      // we only provide inputs if none were provided by the user
      if (opts.target === 'ssr') {
        // this is for dev mode, prod will have own setting
        opts.input = [resolvePath(opts.srcDir, 'entry.ssr')];
      } else if (opts.target === 'client') {
        // not really an entry, just a starting point
        opts.input = [resolvePath(opts.srcDir, 'root')];
      } else {
        // others including lib should be ok already
        opts.input = undefined!;
      }
    }

    if (updatedOpts.outDir) {
      // forced output directory
      opts.outDir = resolvePath(opts.rootDir, updatedOpts.outDir);
    }

    // default output directory
    opts.clientOutDir = resolvePath(opts.rootDir, updatedOpts.clientOutDir || CLIENT_OUT_DIR);
    opts.ssrOutDir = resolvePath(opts.rootDir, updatedOpts.ssrOutDir || SSR_OUT_DIR);
    if (opts.target === 'ssr') {
      // server
      opts.outDir ||= opts.ssrOutDir;
    } else if (opts.target === 'lib') {
      // library
      opts.outDir ||= resolvePath(opts.rootDir, LIB_OUT_DIR);
    } else {
      // client
      opts.outDir ||= opts.clientOutDir;
    }

    if (typeof updatedOpts.manifestOutput === 'function') {
      opts.manifestOutput = updatedOpts.manifestOutput;
    }

    if (updatedOpts.manifestInput) {
      opts.manifestInput = getValidManifest(updatedOpts.manifestInput) || null;
    }

    if (typeof updatedOpts.transformedModuleOutput === 'function') {
      opts.transformedModuleOutput = updatedOpts.transformedModuleOutput;
    }

    if (updatedOpts.scope !== undefined) {
      opts.scope = updatedOpts.scope;
    } else if (!opts.scope && maybeFs) {
      // Use the package name for the scope
      let pkgPath = '';
      try {
        let pkgDir = opts.rootDir;
        while (true) {
          pkgPath = path.resolve(pkgDir, 'package.json');
          if (await maybeFs.promises.stat(pkgPath).catch(() => false)) {
            break;
          }
          const parent = path.resolve(pkgDir, '..');
          if (parent === pkgDir) {
            break;
          }
          pkgDir = parent;
          pkgPath = '';
        }

        if (pkgPath) {
          const pkgString = await maybeFs.promises.readFile(pkgPath, 'utf-8');
          const pkg = JSON.parse(pkgString);
          if (typeof pkg.name === 'string') {
            opts.scope = pkg.name;
          }
        }
      } catch (e) {
        console.warn(
          `could not read ${pkgPath || 'package.json'} to determine package name, ignoring. (${e})`
        );
      }
    }

    if (typeof updatedOpts.resolveQwikBuild === 'boolean') {
      opts.resolveQwikBuild = updatedOpts.resolveQwikBuild;
    }

    if (typeof updatedOpts.devTools === 'object') {
      if ('imageDevTools' in updatedOpts.devTools) {
        opts.devTools.imageDevTools = updatedOpts.devTools.imageDevTools;
      }

      if ('clickToSource' in updatedOpts.devTools) {
        opts.devTools.clickToSource = updatedOpts.devTools.clickToSource;
      }
    }

    if ('inlineStylesUpToBytes' in optimizerOptions) {
      if (typeof optimizerOptions.inlineStylesUpToBytes === 'number') {
        opts.inlineStylesUpToBytes = optimizerOptions.inlineStylesUpToBytes;
      } else if (typeof opts.inlineStylesUpToBytes !== 'number' || opts.inlineStylesUpToBytes < 0) {
        opts.inlineStylesUpToBytes = 0;
      }
    }

    if (typeof updatedOpts.lint === 'boolean') {
      opts.lint = updatedOpts.lint;
    }

    if ('experimental' in updatedOpts) {
      opts.experimental = undefined;
      for (const feature of updatedOpts.experimental ?? []) {
        if (!ExperimentalFeatures[feature as ExperimentalFeatures]) {
          console.error(`Qwik plugin: Unknown experimental feature: ${feature}`);
        } else {
          (opts.experimental ||= {} as any)[feature] = true;
        }
      }
    }

    const out = { ...opts };
    // Make sure to know what the actual input is
    opts.input ||= updatedOpts.input as string[];
    if (opts.input && typeof opts.input === 'string') {
      opts.input = [opts.input];
    }
    return out;
  };

  let hasValidatedSource = false;

  const validateSource = async (resolver: (id: string) => Promise<unknown | undefined>) => {
    if (!hasValidatedSource) {
      hasValidatedSource = true;

      const sys = getSys();
      if (sys.env === 'node') {
        const fs: typeof import('fs') = await sys.dynamicImport('node:fs');
        if (!fs.existsSync(opts.rootDir)) {
          throw new Error(`Qwik rootDir "${opts.rootDir}" not found.`);
        }
        if (typeof opts.srcDir === 'string' && !fs.existsSync(opts.srcDir)) {
          throw new Error(`Qwik srcDir "${opts.srcDir}" not found.`);
        }
        for (const [_, input] of Object.entries(opts.input || {})) {
          const resolved = await resolver(input);
          if (!resolved) {
            throw new Error(`Qwik input "${input}" not found.`);
          }
        }
      }
    }
  };

  let optimizer: Optimizer;
  let qwikLoaderChunkRef: string | undefined;
  let preloaderChunkRef: string | undefined;
  const renderedSegmentExports = new Map<string, string[]>();
  const segmentNamespaceNames = new Map<string, SegmentAnalysis>();
  let segmentNamespacesBuilt = false;
  const buildStart = async (_ctx: Rolldown.PluginContext) => {
    debug(`buildStart()`, opts.buildMode, opts.scope, opts.target, opts.rootDir, opts.srcDir);
    optimizer = getOptimizer();
    if (optimizer.sys.env === 'node' && opts.target === 'ssr' && opts.lint) {
      try {
        linter = await createLinter(optimizer.sys, opts.rootDir, opts.tsconfigFileNames);
      } catch {
        // Nothing
      }
    }

    debug(`transformedOutputs.clear()`);
    clientTransformedOutputs.clear();
    serverTransformedOutputs.clear();
    renderedSegmentExports.clear();
    segmentNamespaceNames.clear();
    segmentNamespacesBuilt = false;

    qwikLoaderChunkRef = undefined;
    preloaderChunkRef = undefined;
    if (opts.target === 'client' && !devServer) {
      // emitFile() is only supported during build, not in Vite serve mode
      const ql = await _ctx.resolve('@qwik.dev/core/qwikloader.js', undefined, {
        skipSelf: true,
      });
      if (ql) {
        // The manifest resolves the loader's output name from this ref.
        qwikLoaderChunkRef = _ctx.emitFile({
          id: ql.id,
          type: 'chunk',
          preserveSignature: 'allow-extension',
        });
      }
      // Emit explicitly because raw-source imports can share its chunk group.
      // The manifest must reference this entry, not an asset URL wrapper.
      const preloader = await _ctx.resolve(QWIK_PRELOADER_ID, undefined, {
        skipSelf: true,
      });
      if (preloader) {
        preloaderChunkRef = _ctx.emitFile({
          id: preloader.id,
          type: 'chunk',
          preserveSignature: 'allow-extension',
        });
      }
    }
  };

  /** Determine if the current module is being processed for a server environment. */
  const getIsServer = (ctx: Rolldown.PluginContext, viteOpts?: { ssr?: boolean }) => {
    return ctx.environment
      ? ctx.environment.config.consumer === 'server'
      : devServer
        ? !!viteOpts?.ssr
        : opts.target === 'ssr' || opts.target === 'test';
  };

  const shouldAssertClientImports = (isServer: boolean) => {
    return !isServer && (opts.target === 'client' || (!!devServer && opts.target === 'ssr'));
  };

  const shouldValidateDevSsrClientOutput = (isServer: boolean) => {
    return !!devServer && isServer && (opts.target === 'client' || opts.target === 'ssr');
  };

  const assertClientCanImport = (pathId: string, importerId?: string | null, isServer = false) => {
    if (shouldAssertClientImports(isServer) && isServerOnlyModule(pathId, opts)) {
      throw new Error(createServerOnlyImportError(pathId, importerId));
    }
  };

  const isServerOnlyImportCandidate = (importId: string) => {
    const normalizedImportId = importId.replace(/\\/g, '/');
    return normalizedImportId.includes('.server') || /(^|\/)server(\/|$)/.test(normalizedImportId);
  };

  const getImportSpecifiers = (ctx: Rolldown.PluginContext, code: string): string[] => {
    const imports = new Set<string>();

    const addSource = (source: any) => {
      if (typeof source?.value === 'string') {
        imports.add(source.value);
      }
    };

    const stack = [ctx.parse(code) as any];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || typeof node !== 'object' || typeof node.type !== 'string') {
        continue;
      }

      if (node.type === 'ImportDeclaration' && node.importKind !== 'type') {
        addSource(node.source);
      } else if (
        (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') &&
        node.exportKind !== 'type'
      ) {
        addSource(node.source);
      } else if (node.type === 'ImportExpression') {
        addSource(node.source);
      } else if (node.type === 'CallExpression' && node.callee?.type === 'Import') {
        addSource(node.arguments?.[0]);
      }

      for (const key of Object.keys(node)) {
        if (key === 'parent') {
          continue;
        }
        const value = node[key];
        if (Array.isArray(value)) {
          for (const child of value) {
            stack.push(child);
          }
        } else {
          stack.push(value);
        }
      }
    }

    return Array.from(imports);
  };

  const assertClientTransformCanImport = async (
    ctx: Rolldown.PluginContext,
    code: string,
    resolveImporterId: string,
    importerId = resolveImporterId
  ) => {
    if (!mightContainServerOnlyImport(code)) {
      return;
    }
    for (const importId of getImportSpecifiers(ctx, code)) {
      if (!isServerOnlyImportCandidate(importId)) {
        continue;
      }
      assertClientCanImport(importId, importerId);
      const resolved = await ctx.resolve(importId, resolveImporterId, { skipSelf: true });
      if (resolved) {
        assertClientCanImport(normalizePath(parseId(resolved.id).pathId), importerId);
      }
    }
  };

  const assertClientTransformOutputCanImport = async (
    ctx: Rolldown.PluginContext,
    output: TransformOutput,
    srcDir: string,
    importerId?: string,
    additionalOnly = false
  ) => {
    const path = getPath();
    for (const mod of output.modules) {
      if (additionalOnly && !isAdditionalFile(mod)) {
        continue;
      }
      const outputPath = normalizePath(path.join(srcDir, mod.path));
      await assertClientTransformCanImport(ctx, mod.code, outputPath, importerId ?? outputPath);
    }
  };

  const resolveTransformableImport = async (
    ctx: Rolldown.PluginContext,
    importId: string,
    importerId: string
  ) => {
    const resolved = await ctx.resolve(importId, importerId, { skipSelf: true });
    if (!resolved || resolved.external || isVirtualId(resolved.id)) {
      return;
    }

    const parsedId = parseId(resolved.id);
    if (parsedId.query) {
      return;
    }

    const resolvedPathId = normalizePath(parsedId.pathId);
    if (isQwikTransformedPath(resolvedPathId)) {
      return resolvedPathId;
    }
  };

  const restoreSsrImportGraphEdges = async (
    ctx: Rolldown.PluginContext,
    inputImports: string[],
    importerId: string
  ): Promise<string[]> => {
    if (inputImports.length === 0) {
      return [];
    }

    const restoredDeps: string[] = [];
    for (const importId of inputImports) {
      const resolvedId = await resolveTransformableImport(ctx, importId, importerId);
      if (!resolvedId) {
        continue;
      }
      restoredDeps.push(resolvedId);
    }

    return restoredDeps;
  };

  let resolveIdCount = 0;
  let doNotEdit = false;
  /**
   * This resolves virtual names and QRL segments/entries. All the rest falls through. We must
   * always return a value for QRL segments because they don't exist on disk.
   *
   * Note: During development, the QRL filenames will be of the form
   * `${parentUrl}_${name}_${hash}.js`, and we might get requests for QRLs from the client before
   * the parent was built. That means we need to recover the parent from the URL and then in the
   * `load()` phase ensure it is built first.
   */
  const resolveId = async (
    ctx: Rolldown.PluginContext,
    id: string,
    importerId: string | undefined,
    resolveOpts?: QwikResolveIdOptions
  ) => {
    if (isVirtualId(id)) {
      return;
    }

    // Intercept requests to open in editor
    const editMatch = devServer && /^(.*)\?editor(:(\d+)(:\d+)?)?$/.exec(id);
    if (editMatch) {
      // Throttle so we don't open multiple times on re-resolve
      if (!doNotEdit) {
        doNotEdit = true;
        setTimeout(() => (doNotEdit = false), 500);

        const [, origId, location] = editMatch;
        // Find the actual file on disk by asking vite to resolve it
        const resolved = await ctx.resolve(origId, importerId);
        if (resolved) {
          const devEnv = ctx.environment as DevEnvironment;
          const file = devEnv.moduleGraph.getModuleById(resolved.id)?.file;
          if (file) {
            const path = `${file}${location}`;
            try {
              console.warn(`Opening in editor: ${path}`);
              const launchEditor = (await import('launch-editor')).default;
              launchEditor(path);
            } catch (e: any) {
              console.error(`Failed to open editor: ${e.message}`);
            }
          }
        }
      }
      return { id: `\0editor` };
    }

    const count = resolveIdCount++;
    const isServer = getIsServer(ctx, resolveOpts);
    debug(`resolveId(${count})`, `begin ${id} | ${isServer ? 'server' : 'client'} | ${importerId}`);

    const parsedImporterId = importerId && parseId(importerId);
    importerId = parsedImporterId && normalizePath(parsedImporterId.pathId);

    // Relative paths must be resolved vs the importer
    if (id.startsWith('.') && parsedImporterId) {
      const path = getPath();
      const importerDir = path.dirname(parsedImporterId.pathId);
      if (importerDir) {
        id = path.resolve(importerDir, id);
      }
    }

    // Split query, remove windows path encoding etc
    const parsedId = parseId(id);
    const pathId = normalizePath(parsedId.pathId);

    let result: Rolldown.ResolveIdResult;

    /** At this point, the request has been normalized. */
    if (!(devServer && resolveOpts?.scan)) {
      assertClientCanImport(pathId, importerId, isServer);
    }

    if (
      /**
       * Check if we know the QRL. During regular builds, we'll encounter and build parents before
       * their QRLs, so this will always match.
       */
      parentIds.get(pathId)
    ) {
      debug(`resolveId(${count}) Resolved already known ${pathId}`);
      result = {
        id: pathId + parsedId.query,
        moduleSideEffects: false,
      };
    } else if (
      /**
       * Now the requests we handle are for one of the virtual modules, or a QRL segment that hasn't
       * been transformed yet.
       */

      // We test with endsWith because the dev server adds the base pathname
      pathId.endsWith(QWIK_BUILD_ID)
    ) {
      if (opts.resolveQwikBuild) {
        debug(`resolveId(${count})`, 'Resolved', QWIK_BUILD_ID);
        result = {
          id: QWIK_BUILD_ID,
          moduleSideEffects: false,
        };
      }
    } else if (pathId.endsWith(QWIK_CLIENT_MANIFEST_ID)) {
      console.error(
        `${importerId ? `${importerId}: ` : ''}importing ${QWIK_CLIENT_MANIFEST_ID} is deprecated. Use \`getClientManifest()\` instead.`
      );
      debug(`resolveId(${count})`, 'Resolved', QWIK_CLIENT_MANIFEST_ID);
      result = {
        id: QWIK_CLIENT_MANIFEST_ID,
        moduleSideEffects: false,
      };
    } else if (!devServer && !isServer && pathId.endsWith(QWIK_PRELOADER_ID)) {
      debug(`resolveId(${count})`, 'Resolved', QWIK_PRELOADER_ID);
      const preloader = await ctx.resolve(QWIK_PRELOADER_ID, importerId, {
        skipSelf: true,
      });
      if (preloader) {
        if (!preloaderChunkRef) {
          preloaderChunkRef = ctx.emitFile({
            id: preloader.id,
            type: 'chunk',
            preserveSignature: 'allow-extension',
          });
        }
        return preloader;
      }
    } else {
      const qrlMatch = /^(?<parent>.*\.[mc]?[jt]sx?)_(?<name>[^/]+)\.js(?<query>$|\?.*$)/.exec(id)
        ?.groups as { parent: string; name: string; query: string } | undefined;

      /**
       * If this looks like a dev qrl filename, it doesn't matter who imports, we have the parentId
       * embedded.
       */
      if (qrlMatch) {
        const { parent, name, query } = qrlMatch;

        const resolvedParent = await ctx.resolve(parent, importerId, { skipSelf: true });
        if (resolvedParent) {
          // Vite likes to add ?v=1234... to the end of the id
          const parentId = resolvedParent.id.split('?')[0];
          /**
           * A request possibly from the browser. It could be our own QRL request or an import URL
           * generated by vite. In any case, only Vite fully knows how to resolve it. Therefore, we
           * must recombine the resolved parent path with the QRL name.
           */
          const isDevUrl = devServer && importerId?.endsWith('.html');
          const resolvedId = isDevUrl ? `${parentId}_${name}.js` : pathId;
          debug(`resolveId(${count})`, `resolved to QRL ${name} of ${parentId}`);
          // Save for lookup by load()
          parentIds.set(resolvedId, parentId);
          result = {
            id: resolvedId + query,
            // QRL segments can't have side effects. Probably never useful, but it's here for consistency
            moduleSideEffects: false,
          };
        } else {
          console.error(`resolveId(${count})`, `QRL parent ${parent} does not exist!`);
        }
      } else if (importerId) {
        /**
         * When we get here it's neither a virtual module nor a QRL segment. However, Rollup can ask
         * us to resolve imports from QRL segments. It seems like importers need to exist on disk
         * for this to work automatically, so for segments we resolve via the parent instead.
         *
         * Note that when a this happens, the segment was already resolved and transformed, so we
         * know about it.
         */
        const importerParentId = parentIds.get(importerId);
        if (importerParentId) {
          debug(`resolveId(${count}) end`, `resolving via ${importerParentId}`);
          // This returns a promise that we can't await because of deadlocking
          return ctx.resolve(id, importerParentId, { skipSelf: true });
        }
      }
    }

    debug(`resolveId(${count}) end`, (result as any)?.id || result);
    return result;
  };

  /**
   * The optimizer can't read tsconfig, so let Vite resolve it for this file and report which
   * decorator lowering it enables.
   */
  const resolveDecoratorOptions = async (
    ctx: Rolldown.PluginContext,
    pathId: string
  ): Promise<DecoratorOptions | undefined> => {
    // Resolve vite from this bundle, not from the optimizer package.
    const { transformWithOxc }: typeof import('vite') = await import('vite');
    const probe = await transformWithOxc(
      '@probe class C { @probe p: string }',
      pathId,
      { lang: 'ts', sourcemap: false },
      undefined,
      (ctx.environment as DevEnvironment | undefined)?.config
    );
    const isLegacy = !probe.code.includes('@probe');
    if (!isLegacy) {
      return undefined;
    }
    return { legacy: true, emitDecoratorMetadata: probe.code.includes('design:type') };
  };

  let loadCount = 0;
  const load = async (
    ctx: Rolldown.PluginContext,
    id: string,
    loadOpts?: Parameters<Extract<Plugin['load'], Function>>[1]
  ): Promise<Rolldown.LoadResult> => {
    if (id === '\0editor') {
      // This doesn't get used, but we need to return something
      return '"opening in editor"';
    }
    if (isVirtualId(id)) {
      return;
    }
    const count = loadCount++;
    const isServer = getIsServer(ctx, loadOpts);

    const parsedId = parseId(id);
    const pathId = normalizePath(parsedId.pathId);
    assertClientCanImport(pathId, undefined, isServer);
    if (id.startsWith('/@fs/')) {
      return;
    }

    // Virtual modules
    if (opts.resolveQwikBuild && id === QWIK_BUILD_ID) {
      debug(`load(${count})`, QWIK_BUILD_ID, opts.buildMode);
      return {
        moduleSideEffects: false,
        code: getQwikBuildModule(isServer, opts.target),
      };
    }
    if (id === QWIK_CLIENT_MANIFEST_ID) {
      debug(`load(${count})`, QWIK_CLIENT_MANIFEST_ID, opts.buildMode);
      return {
        moduleSideEffects: false,
        code: `import { getClientManifest } from '@qwik.dev/core'; export const manifest = getClientManifest();\n`,
      };
    }
    // QRL segments
    id = pathId;
    const outputs = isServer ? serverTransformedOutputs : clientTransformedOutputs;
    if (devServer && !outputs.has(id)) {
      // in dev mode, it could be that the id is a QRL segment that wasn't transformed yet
      const parentId = parentIds.get(id);
      if (parentId) {
        // building here via ctx.load doesn't seem to work (no transform), instead we use the devserver directly
        debug(`load(${count})`, 'transforming QRL parent', parentId);
        const parentModule = devServer.moduleGraph.getModuleById(parentId);
        if (parentModule) {
          await devServer.transformRequest(parentModule.url);
        } else {
          // The parent isn't in THIS server's graph — e.g. SSR was rendered in a
          // different vite server (test tooling, split server/browser SSR). Bootstrap
          // it by id so its QRL segments populate `outputs`. If it genuinely can't be
          // transformed, fall through to the graceful "not found" below rather than
          // throwing (id-vs-url resolution can differ on Windows / with a non-root base).
          try {
            await devServer.transformRequest(parentId);
          } catch (err) {
            console.error(`load(${count})`, `could not transform QRL parent ${parentId}:`, err);
          }
        }
        // The QRL segment should exist now
        if (!outputs.has(id)) {
          debug(`load(${count})`, `QRL segment ${id} not found in ${parentId}`);
          return null;
        }
      }
    }

    const transformedModule = outputs.get(id);

    if (transformedModule) {
      debug(`load(${count})`, 'Found', id);
      let { code } = transformedModule[0];
      const { map, segment } = transformedModule[0];
      const parentId = transformedModule[1];

      // SSR can reference nested qrls that client tree-shaking cannot see.
      if (opts.target === 'client' && !devServer && segment) {
        code = stripQrlPureAnnotations(code);
      }

      // In HMR mode, append self-accept code to QRL segments
      // When the parent file changes, Vite invalidates and re-serves the segment.
      // The custom event will ensure the re-rendering of mounted components, when non-segment files are changed.
      // This is needed to propagate changes from imports that are not QRL parents, for example styles.
      if (devServer?.hot && parentId && opts.devTools.hmr && segment?.ctxName !== 'worker$') {
        const parentUrl = parentId.startsWith(opts.rootDir!)
          ? parentId.slice(opts.rootDir!.length)
          : parentId;
        code +=
          `\nif (import.meta.hot && typeof document !== 'undefined') {import.meta.hot.accept(()=>{` +
          `document.dispatchEvent(new CustomEvent('qHmr', {detail: {files:[${JSON.stringify(parentUrl)}], t: document.__hmrT}}));` +
          `});}`;
      }

      return { code, map, meta: { segment } };
    }

    debug(`load(${count})`, 'Not a QRL or virtual module', id);
    return null;
  };

  let theManifest: string | null | undefined;
  let transformCount = 0;
  const transform = async function (
    ctx: Rolldown.PluginContext,
    code: string,
    id: string,
    transformOpts = {} as Parameters<Extract<Plugin['transform'], Function>>[2]
  ): Promise<Rolldown.SourceDescription | undefined> {
    if (isVirtualId(id)) {
      return;
    }
    const isServer = getIsServer(ctx, transformOpts);
    const currentOutputs = isServer ? serverTransformedOutputs : clientTransformedOutputs;
    if (currentOutputs.has(id)) {
      // This is a QRL segment, and we don't need to process it any further
      return;
    }

    let shouldReturn = false;

    const count = transformCount++;

    const optimizer = getOptimizer();
    const path = getPath();

    const { pathId } = parseId(id);
    const normalizedPathId = normalizePath(pathId);
    assertClientCanImport(normalizedPathId, undefined, isServer);
    const parsedPathId = path.parse(pathId);
    const dir = parsedPathId.dir;
    const base = parsedPathId.base;
    let map;
    let meta;

    // Prebuilt Qwik libraries (core included) are never edited and their decorators are compiled.
    const isPrebuiltLibrary = TRANSFORM_REGEX.test(pathId);
    const isHmr = devServer?.hot && opts.devTools.hmr && !isPrebuiltLibrary;
    const mode =
      opts.target === 'lib'
        ? 'lib'
        : opts.buildMode === 'development'
          ? isHmr
            ? 'hmr'
            : 'dev'
          : 'prod';

    if (mode !== 'lib') {
      // this messes a bit with the source map, but it's ok for if statements
      code = code.replaceAll(/__EXPERIMENTAL__\.(\w+)/g, (_, feature) => {
        shouldReturn = true;
        if (opts.experimental?.[feature as ExperimentalFeatures]) {
          return 'true';
        }
        return 'false';
      });
    }

    if (isQwikTransformedPath(pathId)) {
      /** Strip client|server code from qwik server|client, but not in lib/test */
      const strip = opts.target === 'client' || opts.target === 'ssr';
      debug(
        `transform(${count})`,
        `Transforming ${id} (for: ${isServer ? 'server' : 'client'}${strip ? ', strip' : ''})`
      );

      let filePath = base;
      if (opts.srcDir) {
        filePath = path.relative(opts.srcDir, pathId);
      }
      filePath = normalizePath(filePath);
      const srcDir = opts.srcDir ? opts.srcDir : normalizePath(dir);
      const entryStrategy: EntryStrategy = opts.entryStrategy;
      let devPath: string | undefined;
      const moduleGraph =
        (ctx.environment as DevEnvironment | undefined)?.moduleGraph ?? devServer?.moduleGraph;
      if (moduleGraph) {
        devPath = moduleGraph.getModuleById(pathId)?.url;
        // Fallback: if the module isn't in the graph yet (first transform),
        // compute a root-relative URL path that matches what hotUpdate sends.
        if (!devPath && opts.rootDir) {
          const rootDir = normalizePath(opts.rootDir);
          const normalizedId = normalizePath(pathId);
          if (normalizedId.startsWith(rootDir)) {
            devPath = normalizedId.slice(rootDir.length);
            if (!devPath.startsWith('/')) {
              devPath = '/' + devPath;
            }
          }
        }
      }
      const transformOpts: TransformModulesOptions = {
        input: [{ code, path: filePath, devPath }],
        entryStrategy: isServer ? { type: 'hoist' } : entryStrategy,
        minify: 'simplify',
        // Always enable sourcemaps in dev for click-to-source
        sourceMaps: opts.sourcemap || 'development' === opts.buildMode,
        transpileTs: true,
        transpileJsx: true,
        explicitExtensions: true,
        preserveFilenames: true,
        srcDir,
        rootDir: opts.rootDir,
        mode,
        scope: opts.scope || undefined,
        isServer,
        decorator:
          !isPrebuiltLibrary && mightContainDecorators(code)
            ? await resolveDecoratorOptions(ctx, pathId)
            : undefined,
      };

      if (strip) {
        if (isServer) {
          transformOpts.stripCtxName = CLIENT_STRIP_CTX_NAME;
          transformOpts.stripEventHandlers = true;
          transformOpts.regCtxName = REG_CTX_NAME;
        } else {
          transformOpts.stripCtxName = SERVER_STRIP_CTX_NAME;
          transformOpts.stripExports = SERVER_STRIP_EXPORTS;
        }
      }

      const now = Date.now();
      const newOutput = await optimizer.transformModules(transformOpts);
      debug(`transform(${count})`, `done in ${Date.now() - now}ms`);
      if (devPath) {
        const resolveWorkerChunkPath = createDevWorkerQrlChunkResolver(devPath);
        for (const outputModule of newOutput.modules) {
          outputModule.code = rewriteWorkerQrlChunkPlaceholders(
            outputModule.code,
            resolveWorkerChunkPath
          );
        }
      }
      const module = newOutput.modules.find((mod) => !isAdditionalFile(mod))!;

      if (shouldAssertClientImports(isServer)) {
        await assertClientTransformOutputCanImport(ctx, newOutput, srcDir, normalizedPathId);
      } else if (shouldValidateDevSsrClientOutput(isServer) && mightContainServerOnlyImport(code)) {
        const clientTransformOpts: TransformModulesOptions = {
          ...transformOpts,
          entryStrategy,
          isServer: false,
        };
        if (strip) {
          clientTransformOpts.stripCtxName = SERVER_STRIP_CTX_NAME;
          clientTransformOpts.stripExports = SERVER_STRIP_EXPORTS;
          clientTransformOpts.stripEventHandlers = undefined;
          clientTransformOpts.regCtxName = undefined;
        }
        await assertClientTransformOutputCanImport(
          ctx,
          await optimizer.transformModules(clientTransformOpts),
          srcDir,
          normalizedPathId,
          true
        );
      }

      // uncomment to show transform results
      // debug({ isServer, strip }, transformOpts, newOutput);
      diagnosticsCallback(newOutput.diagnostics, optimizer, srcDir);

      let restoredSsrImportDeps: string[] = [];
      if (isServer && strip) {
        restoredSsrImportDeps = await restoreSsrImportGraphEdges(ctx, module.imports ?? [], id);
      }

      if (isServer) {
        if (newOutput.diagnostics.length === 0 && linter) {
          linter.lint(ctx, code, id);
        }
      } else {
        clientResults.set(id, newOutput);
      }
      const deps = new Set<string>();
      const allTransformedCode =
        opts.target === 'client' && !devServer
          ? newOutput.modules.map((mod) => mod.code).join('\n')
          : '';
      for (const mod of newOutput.modules) {
        // TODO handle noop modules
        if (mod !== module) {
          const key = normalizePath(path.join(srcDir, mod.path));
          debug(`transform(${count})`, `segment ${key}`, mod.segment!.displayName);
          parentIds.set(key, id);
          currentOutputs.set(key, [mod, id]);
          deps.add(key);
          if (devServer) {
            const mod = devServer.moduleGraph.getModuleById(key);
            if (mod) {
              // not sure if this works
              devServer.moduleGraph.invalidateModule(mod);
            }
          }
          if (
            opts.target === 'client' &&
            !devServer &&
            mod.segment &&
            !mod.segment.parent &&
            (!hasStaticQrlReference(allTransformedCode, mod.segment.name) ||
              hasStaticImportOf(ctx, mod.code, key, normalizedPathId, path, normalizePath))
          ) {
            // Orphaned or circular root qrls need their own entries.
            ctx.emitFile({
              id: key,
              type: 'chunk',
              // A group chunk drops the symbol name of a re-export, so it gets a facade chunk.
              preserveSignature:
                isReExportSegment(mod.code) && !CORE_SEGMENT_MODULE.test(key)
                  ? 'strict'
                  : 'allow-extension',
            });
          }
          // Notify segment callbacks
          if (mod.segment && segmentCallbacks.size > 0) {
            for (const cb of segmentCallbacks) {
              cb(id, mod.segment);
            }
          }
        }
      }
      for (const restoredDep of restoredSsrImportDeps) {
        deps.add(restoredDep);
      }

      ctx.addWatchFile(id);

      code = module.code;
      map = module.map;
      meta = {
        segment: module.segment,
        qwikdeps: Array.from(deps),
      };
      shouldReturn = true;
    }

    if (code.includes(`globalThis.${globalManifestKey}`)) {
      if (theManifest === undefined) {
        theManifest = await getQwikServerManifest(isServer);
      }
      const s = new MagicString(code);
      // Always replace the check
      s.replace(`!globalThis.${globalManifestKey}`, 'false');
      if (theManifest) {
        s.replace(`globalThis.${globalManifestKey}`, theManifest);
      }
      code = s.toString();
      // Don't clobber the original source map if we already have one from the transform
      map ||= s.generateMap({ source: id, includeContent: false });
      shouldReturn = true;
      debug(`transform(${count})`, `Replaced globalThis.${globalManifestKey} with manifest input`);
    }

    if (shouldReturn) {
      if (isPublicVirtualId(id)) {
        map = null;
      }
      return { code, map, meta };
    }
    debug(`transform(${count})`, 'Not transforming', id);
  };

  type OutputAnalyzer = {
    addInjection: (b: GlobalInjections) => void;
    generateManifest: (extra?: Partial<QwikManifest>) => Promise<QwikManifest>;
    canonPath: (p: string) => string;
  };

  const createOutputAnalyzer = (
    rollupBundle: Rolldown.OutputBundle,
    getModuleInfo: Rolldown.PluginContext['getModuleInfo'],
    qwikLoaderFileName?: string,
    preloaderFileName?: string
  ) => {
    const injections: GlobalInjections[] = [];

    const outputAnalyzer: OutputAnalyzer = {
      addInjection: (b: GlobalInjections) => injections.push(b),
    } as Partial<OutputAnalyzer> as OutputAnalyzer;

    outputAnalyzer.generateManifest = async (extra?: Partial<QwikManifest>) => {
      const optimizer = getOptimizer();
      const path = optimizer.sys.path;

      const buildPath = path.resolve(opts.rootDir, opts.outDir, 'build');
      const canonPath = (p: string) =>
        path.relative(buildPath, path.resolve(opts.rootDir, opts.outDir, p));
      outputAnalyzer.canonPath = canonPath;

      const segments = Array.from(clientResults.values())
        .flatMap((r) => r.modules)
        .map((mod) => mod.segment)
        .filter((h) => !!h) as SegmentAnalysis[];

      const manifest = generateManifestFromBundles(
        path,
        segments,
        injections,
        rollupBundle,
        opts,
        debug,
        canonPath,
        getModuleInfo,
        qwikLoaderFileName,
        preloaderFileName,
        eagerModuleTests
      );
      if (extra) {
        Object.assign(manifest, extra);
      }

      for (const symbol of Object.values(manifest.symbols)) {
        if (symbol.origin) {
          symbol.origin = normalizePath(symbol.origin);
        }
      }

      for (const bundle of Object.values(manifest.bundles)) {
        if (bundle.origins) {
          bundle.origins = bundle.origins.sort();
        }
      }

      manifest.manifestHash = hashCode(JSON.stringify(manifest));

      return manifest;
    };

    return outputAnalyzer;
  };

  const getOptions = () => opts;

  /** Whether a module's output depends on in-memory state that a transform cache would skip. */
  const isCompiledModule = (id: string) => {
    const { pathId } = parseId(id);
    return (
      isQwikTransformedPath(pathId) ||
      clientTransformedOutputs.has(pathId) ||
      serverTransformedOutputs.has(pathId)
    );
  };

  const getTransformedOutputs = () => {
    return Array.from(clientTransformedOutputs.values()).map((t) => {
      return t[0];
    });
  };

  const debug = (...str: any[]) => {
    if (opts.debug) {
      // eslint-disable-next-line no-console
      console.debug(`[QWIK PLUGIN: ${id}]`, ...str);
    }
  };

  const log = (...str: any[]) => {
    // eslint-disable-next-line no-console
    console.log(`[QWIK PLUGIN: ${id}]`, ...str);
  };

  const onDiagnostics = (cb: (d: Diagnostic[], optimizer: Optimizer, srcDir: string) => void) => {
    diagnosticsCallback = cb;
  };

  /** Convert windows backslashes to forward slashes if possible */
  const normalizePath = (id: string) => lazyNormalizePath(id);

  function getQwikBuildModule(isServer: boolean, _target: QwikBuildTarget) {
    const isDev = opts.buildMode === 'development';
    if (isDev) {
      return `// @qwik.dev/core/build
export const isBrowser = /*#__PURE__*/ (() =>
  typeof window !== 'undefined' &&
  typeof HTMLElement !== 'undefined' &&
  !!window.document &&
  String(HTMLElement).includes('[native code]'))();
export const isServer = !isBrowser;
export const isDev = true;
`;
    }

    return `// @qwik.dev/core/build
export const isServer = ${JSON.stringify(isServer)};
export const isBrowser = ${JSON.stringify(!isServer)};
export const isDev = ${JSON.stringify(isDev)};
`;
  }

  async function getQwikServerManifest(isServer: boolean) {
    if (
      !opts.manifestInput &&
      opts.target === 'ssr' &&
      opts.buildMode === 'production' &&
      maybeFs
    ) {
      const path = getPath();
      let clientManifestPath =
        opts.manifestInputPath || path.resolve(opts.clientOutDir, Q_MANIFEST_FILENAME);
      if (!(await maybeFs.promises.stat(clientManifestPath).catch(() => false))) {
        clientManifestPath = path.resolve(opts.rootDir, CLIENT_OUT_DIR, Q_MANIFEST_FILENAME);
      }
      try {
        const clientManifestStr = await maybeFs.promises.readFile(clientManifestPath, 'utf-8');
        opts.manifestInput = getValidManifest(JSON.parse(clientManifestStr)) || null;
        // eslint-disable-next-line no-console
        console.info('Read client manifest from', clientManifestPath);
      } catch (e) {
        console.warn(
          `\n==========\n` +
            `Could not read Qwik client manifest ${clientManifestPath}.\n` +
            `Make sure you provide it to the qwikVite plugin via the \`manifestInput\` \`manifestInputPath\`  arguments, or to the SSR renderer via the \`manifest\` argument, or define it in \`globalThis.__QWIK_MANIFEST__\` before the server bundle is loaded, or embed it in the server bundle by replacing \`globalThis.__QWIK_MANIFEST__\`.\n` +
            `Without the manifest, the SSR renderer will not be able to generate event handlers.\n` +
            `(${e})\n` +
            `==========\n`
        );
      }
    }

    const manifest = isServer ? opts.manifestInput : null;
    let serverManifest: ServerQwikManifest | null = null;
    if (manifest?.manifestHash) {
      serverManifest = {
        manifestHash: manifest.manifestHash,
        preloader: manifest.preloader,
        qwikLoader: manifest.qwikLoader,
        core: manifest.core,
        eagerBundles: manifest.eagerBundles,
        bundleGraphAsset: manifest.bundleGraphAsset,
        injections: manifest.injections,
        mapping: manifest.mapping,
        bundleGraph: manifest.bundleGraph,
      };
    }
    return serverManifest && JSON.stringify(serverManifest);
  }

  function setSourceMapSupport(sourcemap: boolean) {
    opts.sourcemap = sourcemap;
  }

  // Only used in Vite dev mode, called per-environment
  function hotUpdate(environment: DevEnvironment, ctx: HotUpdateOptions) {
    const isServer = environment.name === 'ssr';
    debug('hotUpdate()', ctx.file, environment.name);

    const outputs = isServer ? serverTransformedOutputs : clientTransformedOutputs;

    for (const mod of ctx.modules) {
      const { id } = mod;
      if (id) {
        debug('hotUpdate()', `invalidate ${id}`);
        clientResults.delete(id);
        for (const [key, [_, parentId]] of outputs) {
          if (parentId === id) {
            debug('hotUpdate()', `invalidate ${id} segment ${key}`);
            outputs.delete(key);
            const segMod = environment.moduleGraph.getModuleById(key);
            if (segMod) {
              environment.moduleGraph.invalidateModule(segMod);
            }
          }
        }
      }
    }
  }

  /** Client-only; the server bundle needs no Qwik chunking. */
  const codeSplitting = (): CodeSplittingOptions => {
    const getSegmentGroupName = (segment: SegmentAnalysis) => {
      // Group segments by entry or Qwik Insights hash.
      const chunkName =
        (opts.entryStrategy as SmartEntryStrategy).manual?.[segment.hash] || segment.entry;
      return chunkName ? sanitizeChunkGroupName(chunkName) : null;
    };
    // A styles value that isn't a plain re-export (`useStyles$(`${a}${b}`)`) reads its imports
    // on load. Left to the bundler, they land in the segment's entry chunk, which cycles with the
    // group chunk and is read before it runs. So they join the styles segments' group.
    const getValueImportGroupName = (info: ModuleInfo, ctx: ChunkingContext) => {
      if (info.isEntry || info.dynamicImporters.length || !info.importers.length) {
        return null;
      }
      const groupNames = new Set<string | null>();
      for (const importer of info.importers) {
        const importerInfo = ctx.getModuleInfo(importer);
        const segment = importerInfo?.meta.segment as SegmentAnalysis | undefined;
        if (!segment || !isStylesValueSegment(segment, importerInfo!.code)) {
          return null;
        }
        groupNames.add(getSegmentGroupName(segment));
      }
      const [groupName] = groupNames;
      return groupNames.size === 1 ? groupName : null;
    };
    const getGroupName = (id: string, ctx: ChunkingContext): string | null => {
      const info = ctx?.getModuleInfo(id);
      if (!info) {
        return null;
      }
      const segment = info.meta.segment as SegmentAnalysis | undefined;
      return segment ? getSegmentGroupName(segment) : getValueImportGroupName(info, ctx);
    };
    return {
      groups: [
        {
          ...QWIK_OWNED_GROUP,
          name: 'qwik-preloader',
          test: (id) => id.endsWith('@qwik.dev/core/build') || QWIK_PRELOADER_MODULE.test(id),
        },
        {
          ...QWIK_OWNED_GROUP,
          name: 'qwikloader',
          test: QWIK_LOADER_MODULE,
        },
        {
          includeDependenciesRecursively: false,
          debugName: 'qwik-segments',
          name: getGroupName,
        },
        {
          ...QWIK_OWNED_GROUP,
          debugName: 'qwik-core',
          name: (id, ctx) => {
            const code = CORE_SEGMENT_MODULE.test(id) && ctx.getModuleInfo(id)?.code;
            return CORE_MODULE.test(id) || (code && isReExportSegment(code)) ? 'qwik-core' : null;
          },
        },
      ],
    };
  };

  const renderChunk = (
    ctx: Rolldown.PluginContext,
    code: string,
    chunk: Rolldown.RenderedChunk
  ) => {
    if (opts.target !== 'client') {
      return null;
    }

    const missingSymbols = new Set<string>();
    for (const [id, renderedModule] of Object.entries(chunk.modules)) {
      const segment = ctx.getModuleInfo(id)?.meta.segment as SegmentAnalysis | undefined;
      if (
        segment &&
        renderedModule.code &&
        !chunk.exports.includes(segment.name) &&
        !missingSymbols.has(segment.name)
      ) {
        missingSymbols.add(segment.name);
      }
    }
    if (!segmentNamespacesBuilt) {
      for (const [id, [module]] of clientTransformedOutputs) {
        if (module.segment) {
          segmentNamespaceNames.set(segmentNamespaceObjectName(id), module.segment);
        }
      }
      segmentNamespacesBuilt = true;
    }
    const missingNamespaces = findMissingSegmentNamespaces(ctx, code, segmentNamespaceNames);
    if (missingSymbols.size === 0 && missingNamespaces.size === 0) {
      return null;
    }

    const symbolsToBind = new Set(missingSymbols);
    for (const segment of missingNamespaces.values()) {
      symbolsToBind.add(segment.name);
    }
    const bindings = findSegmentBindings(ctx, code, symbolsToBind);
    for (const symbol of symbolsToBind) {
      if (!bindings.has(symbol)) {
        throw new Error(
          `Qwik segment ${symbol} is in ${chunk.fileName}, but has no exportable binding.`
        );
      }
    }
    if (missingSymbols.size > 0) {
      renderedSegmentExports.set(chunk.fileName, [...missingSymbols]);
    }
    const exportedBindings = [...missingSymbols].map((symbol) => {
      const binding = bindings.get(symbol)!;
      return binding === symbol ? symbol : `${binding} as ${symbol}`;
    });
    const s = new MagicString(code);
    for (const [namespace, segment] of missingNamespaces) {
      s.append(
        `\nvar ${namespace} = Object.defineProperty({}, ${JSON.stringify(segment.name)}, { get: () => ${bindings.get(segment.name)!}, enumerable: true });`
      );
    }
    if (exportedBindings.length > 0) {
      s.append(`
export { ${exportedBindings.join(', ')} };
`);
    }
    return {
      code: s.toString(),
      map: s.generateMap({ hires: true }),
    };
  };

  async function generateManifest(
    ctx: Rolldown.PluginContext,
    rollupBundle: Rolldown.OutputBundle,
    bundleGraphAdders?: Set<BundleGraphAdder>,
    manifestExtra?: Partial<QwikManifest>
  ) {
    for (const outputBundle of Object.values(rollupBundle)) {
      if (outputBundle.type !== 'chunk') {
        continue;
      }
      for (const symbol of renderedSegmentExports.get(outputBundle.preliminaryFileName) ?? []) {
        if (!outputBundle.exports.includes(symbol)) {
          outputBundle.exports.push(symbol);
        }
      }
    }
    const qwikLoaderFileName = qwikLoaderChunkRef ? ctx.getFileName(qwikLoaderChunkRef) : undefined;
    const preloaderFileName = preloaderChunkRef ? ctx.getFileName(preloaderChunkRef) : undefined;
    const outputAnalyzer = createOutputAnalyzer(
      rollupBundle,
      (id) => ctx.getModuleInfo(id),
      qwikLoaderFileName,
      preloaderFileName
    );
    const manifest = await outputAnalyzer.generateManifest(manifestExtra);

    manifest.platform = {
      ...manifestExtra?.platform,
      rollup: ctx.meta?.rollupVersion || '',
      env: optimizer.sys.env,
      os: optimizer.sys.os,
    };
    if (optimizer.sys.env === 'node') {
      manifest.platform!.node = process.versions.node;
    }

    const bundleGraph = convertManifestToBundleGraph(manifest, bundleGraphAdders);
    const bgAsset = ctx.emitFile({
      type: 'asset',
      name: 'bundle-graph.json',
      source: JSON.stringify(bundleGraph),
    });
    const bgPath = ctx.getFileName(bgAsset);
    manifest.bundleGraphAsset = bgPath;
    // The server manifest copies it for SSR.
    manifest.bundleGraph = bundleGraph;
    // we already generated the assets list so we need to update it
    manifest.assets![bgPath] = {
      name: 'bundle-graph.json',
      size: bundleGraph.length,
    };

    const manifestStr = JSON.stringify(manifest, null, '\t');
    ctx.emitFile({
      fileName: Q_MANIFEST_FILENAME,
      type: 'asset',
      source: manifestStr,
    });

    if (typeof opts.manifestOutput === 'function') {
      await opts.manifestOutput(manifest);
    }

    if (typeof opts.transformedModuleOutput === 'function') {
      await opts.transformedModuleOutput(getTransformedOutputs());
    }

    return manifest;
  }

  return {
    buildStart,
    createOutputAnalyzer,
    getQwikBuildModule,
    getOptimizer,
    getOptions,
    getPath,
    getSys,
    getTransformedOutputs,
    init,
    load,
    debug,
    log,
    normalizeOptions,
    normalizePath,
    onDiagnostics,
    resolveId,
    segmentCallbacks,
    eagerModuleTests,
    transform,
    validateSource,
    setSourceMapSupport,
    configureServer,
    hotUpdate,
    codeSplitting,
    renderChunk,
    generateManifest,
    isCompiledModule,
  };
}

/** Convert windows backslashes to forward slashes */
export const makeNormalizePath = (sys: OptimizerSystem) => (id: string) => {
  if (typeof id === 'string') {
    if (isWin(sys.os)) {
      // MIT https://github.com/sindresorhus/slash/blob/main/license
      // Convert Windows backslash paths to slash paths: foo\\bar ➔ foo/bar
      const isExtendedLengthPath = id.startsWith('\\\\?\\');
      if (!isExtendedLengthPath) {
        const hasNonAscii = /[^\u0000-\u0080]+/.test(id); // eslint-disable-line no-control-regex
        if (!hasNonAscii) {
          id = id.replace(/\\/g, '/');
        }
      }
      // windows normalize
      return sys.path.posix.normalize(id);
    }
    // posix normalize
    return sys.path.normalize(id);
  }
  return id;
};

function isAdditionalFile(mod: TransformModule) {
  return mod.isEntry || mod.segment;
}

const isPublicVirtualId = (id: string) => id.startsWith('virtual:');

/**
 * Cheap pre-check; a false positive costs an extra transform and a Vite import, which the browser
 * REPL lacks. Bundler annotations like `/* @__PURE__ *\/` are not decorators.
 */
export const mightContainDecorators = (code: string) =>
  /(?:^|[\s(,])@(?!__PURE__|__NO_SIDE_EFFECTS__)[\p{ID_Start}$_]/mu.test(code);

const TRANSFORM_EXTS = {
  '.jsx': true,
  '.ts': true,
  '.tsx': true,
} as const;

/**
 * Any file that matches this needs to be processed by Qwik to extract QRL segments etc. Used in
 * libraries.
 *
 * @internal
 */
export const TRANSFORM_REGEX = /\.qwik\.[mc]?js$/;

const isQwikTransformedPath = (pathId: string) =>
  pathId.slice(pathId.lastIndexOf('.')).toLowerCase() in TRANSFORM_EXTS ||
  TRANSFORM_REGEX.test(pathId);

export const QWIK_CORE_ID = '@qwik.dev/core';

export const QWIK_CORE_INTERNAL_ID = '@qwik.dev/core/internal';

export const QWIK_CORE_SERIALIZER_ID = '@qwik.dev/core/internal/serializer';

export const QWIK_BUILD_ID = '@qwik.dev/core/build';

export const QWIK_JSX_RUNTIME_ID = '@qwik.dev/core/jsx-runtime';

export const QWIK_JSX_DEV_RUNTIME_ID = '@qwik.dev/core/jsx-dev-runtime';

export const QWIK_CORE_SERVER = '@qwik.dev/core/server';

/** To be removed in v3 */
export const QWIK_CLIENT_MANIFEST_ID = '@qwik-client-manifest';

export const QWIK_PRELOADER_ID = '@qwik.dev/core/preloader';
export const SRC_DIR_DEFAULT = 'src';

export const CLIENT_OUT_DIR = 'dist';

export const SSR_OUT_DIR = 'server';

const LIB_OUT_DIR = 'lib';

export const Q_MANIFEST_FILENAME = 'q-manifest.json';

/** @public */
export interface QwikPluginDevTools {
  /**
   * Validates image sizes for CLS issues during development. In case of issues, provides you with a
   * correct image size resolutions. If set to `false`, image dev tool will be disabled.
   *
   * Default `true`
   */
  imageDevTools?: boolean | true;
  /**
   * Press-hold the defined keys to enable qwik dev inspector. By default the behavior is activated
   * by pressing the left or right `Alt` key. If set to `false`, qwik dev inspector will be
   * disabled.
   *
   * Valid values are `KeyboardEvent.code` values. Please note that the 'Left' and 'Right' suffixes
   * are ignored.
   */
  clickToSource?: string[] | false;
  /**
   * Enable HMR for Qwik components. When enabled, editing a component file re-renders only that
   * component without a full page reload, preserving client state.
   *
   * Set this to `false` for full page reloads on component edits.
   *
   * Default `true`
   */
  hmr?: boolean;
}

export interface QwikPluginOptions {
  csr?: boolean;
  buildMode?: QwikBuildMode;
  debug?: boolean;
  entryStrategy?: EntryStrategy;
  rootDir?: string;
  tsconfigFileNames?: string[];
  /** @deprecated No longer used */
  vendorRoots?: string[];
  manifestOutput?: ((manifest: QwikManifest) => Promise<void> | void) | null;
  manifestInput?: QwikManifest | null;
  manifestInputPath?: string | null;
  input?: string[] | string | { [entry: string]: string };
  outDir?: string;
  ssrOutDir?: string;
  clientOutDir?: string;
  srcDir?: string | null;
  scope?: string | null;
  /** @deprecated Not used */
  srcInputs?: TransformModuleInput[] | null;
  sourcemap?: boolean;
  resolveQwikBuild?: boolean;
  target?: QwikBuildTarget;
  transformedModuleOutput?:
    | ((transformedModules: TransformModule[]) => Promise<void> | void)
    | null;
  devTools?: QwikPluginDevTools;
  /**
   * Inline styles up to a certain size (in bytes) instead of using a separate file.
   *
   * Default: 20kb (20,000bytes)
   */
  inlineStylesUpToBytes?: number;
  /**
   * Run eslint on the source files for the ssr build or dev server. This can slow down startup on
   * large projects. Defaults to `true`
   */
  lint?: boolean;
  /**
   * Experimental features. These can come and go in patch releases, and their API is not guaranteed
   * to be stable between releases.
   */
  experimental?: (keyof typeof ExperimentalFeatures)[];
}

export interface NormalizedQwikPluginOptions extends Omit<
  Required<QwikPluginOptions>,
  'input' | 'vendorRoots' | 'srcInputs' | 'experimental'
> {
  input: string[] | { [entry: string]: string } | undefined;
  experimental: Record<keyof typeof ExperimentalFeatures, boolean> | undefined;
}

export type QwikPlugin = ReturnType<typeof createQwikPlugin>;

/** @public */
export type QwikBuildTarget = 'client' | 'ssr' | 'lib' | 'test';

/** @public */
export type QwikBuildMode = 'production' | 'development';

const globalManifestKey = '__QWIK_MANIFEST__';

const STYLES_CTX_NAMES = new Set(['useStyles$', 'useStylesScoped$']);

/** A qrl of an imported binding, like `$(importedFn)`, compiles to a re-export without a value. */
const isReExportSegment = (code: string) => !code.includes('export const ');

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const hasStaticQrlReference = (code: string, symbol: string) => {
  const escapedSymbol = escapeRegExp(symbol);
  const symbolPattern = new RegExp(`["']${escapedSymbol}["']`, 'g');
  const variables = new Set<string>();
  let symbolMatch: RegExpExecArray | null;
  let sawSymbol = false;
  let sawImportCreation = false;
  let directCreation = false;
  while ((symbolMatch = symbolPattern.exec(code))) {
    sawSymbol = true;
    const before = code.slice(Math.max(0, symbolMatch.index - 1000), symbolMatch.index);
    const statement = before.slice(before.lastIndexOf(';') + 1);
    if (!/\bimport\s*\(/.test(statement)) {
      continue;
    }
    sawImportCreation = true;
    const declaration = statement.match(
      /(?:const|let|var)\s+([$\w]+)\s*=\s*(?:\/\*[\s\S]*?\*\/\s*)?(?:qrlDEV\d*|qrl|inlinedQrl)\s*\(/
    );
    if (declaration) {
      variables.add(declaration[1]);
    } else if (!statement.includes('import.meta.env.SSR')) {
      directCreation = true;
    }
  }
  if (!sawSymbol || !sawImportCreation) {
    return false;
  }
  if (directCreation || variables.size === 0) {
    return true;
  }
  for (const variable of variables) {
    const escapedVariable = escapeRegExp(variable);
    const referencePattern = new RegExp(`\\b${escapedVariable}\\b`, 'g');
    let references = 0;
    let referenceMatch: RegExpExecArray | null;
    while ((referenceMatch = referencePattern.exec(code))) {
      const statementEnd = code.indexOf(';', referenceMatch.index);
      const statementStart = code.lastIndexOf(';', referenceMatch.index) + 1;
      // SSR conditionals are removed after this scan.
      if (!code.slice(statementStart, statementEnd).includes('import.meta.env.SSR')) {
        references++;
      }
    }
    const declarations =
      code.match(new RegExp(`(?:const|let|var)\\s+${escapedVariable}\\s*=`, 'g'))?.length ?? 0;
    if (references > declarations) {
      return true;
    }
  }
  return false;
};

const hasStaticImportOf = (
  ctx: Rolldown.PluginContext,
  code: string,
  importerId: string,
  importeeId: string,
  path: Optimizer['sys']['path'],
  normalizePath: (id: string) => string
) => {
  const importeeStem = path.basename(importeeId, path.extname(importeeId));
  if (!code.includes(importeeStem)) {
    return false;
  }
  let ast: any;
  try {
    ast = ctx.parse(code);
  } catch {
    // Unparseable segments can hide circular imports, so retain them.
    return true;
  }
  for (const node of ast.body ?? []) {
    const isStaticImport = node.type === 'ImportDeclaration' && node.importKind !== 'type';
    const isStaticReExport =
      (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') &&
      node.exportKind !== 'type';
    if (!isStaticImport && !isStaticReExport) {
      continue;
    }
    const specifier = node.source?.value;
    if (typeof specifier !== 'string' || !specifier.startsWith('.')) {
      continue;
    }
    const resolved = normalizePath(path.resolve(path.dirname(importerId), specifier));
    if (resolved === importeeId) {
      return true;
    }
  }
  return false;
};

const stripQrlPureAnnotations = (code: string) => {
  const annotation = /\/\*#__PURE__\*\/\s+(qrl(?:DEV\d*)?\()/y;
  let output = '';
  let index = 0;
  let state: 'code' | 'single' | 'double' | 'template' | 'line-comment' | 'block-comment' = 'code';
  while (index < code.length) {
    const char = code[index];
    const next = code[index + 1];
    if (state === 'code') {
      annotation.lastIndex = index;
      const match = annotation.exec(code);
      if (match) {
        output += match[1];
        index += match[0].length;
        continue;
      }
      if (char === "'") {
        state = 'single';
      } else if (char === '"') {
        state = 'double';
      } else if (char === '`') {
        state = 'template';
      } else if (char === '/' && next === '/') {
        state = 'line-comment';
      } else if (char === '/' && next === '*') {
        state = 'block-comment';
      }
      output += char;
      index++;
      continue;
    }
    if (state === 'line-comment') {
      output += char;
      index++;
      if (char === '\n') {
        state = 'code';
      }
      continue;
    }
    if (state === 'block-comment') {
      output += char;
      index++;
      if (char === '*' && next === '/') {
        output += next;
        index++;
        state = 'code';
      }
      continue;
    }
    output += char;
    index++;
    if (char === '\\') {
      if (index < code.length) {
        output += code[index];
        index++;
      }
      continue;
    }
    if (
      (state === 'single' && char === "'") ||
      (state === 'double' && char === '"') ||
      (state === 'template' && char === '`')
    ) {
      state = 'code';
    }
  }
  return output;
};

const segmentNamespaceObjectName = (id: string) => {
  const basename = id.slice(id.lastIndexOf('/') + 1).replace(/\.js$/, '');
  return `${basename.replace(/\W/g, '_')}_exports`;
};

const findMissingSegmentNamespaces = (
  ctx: Rolldown.PluginContext,
  code: string,
  namespaces: Map<string, SegmentAnalysis>
) => {
  const missing = new Map<string, SegmentAnalysis>();
  const exportedNamespaces = new Set<string>();
  if (!code.includes('_exports')) {
    return missing;
  }
  const ast = ctx.parse(code) as any;
  for (const node of ast.body) {
    if (node.type !== 'ExportNamedDeclaration' || node.source) {
      continue;
    }
    for (const specifier of node.specifiers ?? []) {
      const name = specifier.local?.name;
      if (namespaces.has(name)) {
        exportedNamespaces.add(name);
      }
    }
  }
  if (exportedNamespaces.size === 0) {
    return missing;
  }
  const bindings = findSegmentBindings(ctx, code, exportedNamespaces);
  for (const namespace of exportedNamespaces) {
    if (!bindings.has(namespace)) {
      missing.set(namespace, namespaces.get(namespace)!);
    }
  }
  return missing;
};

const findNamespaceBindings = (value: any, symbols: Set<string>, bindings: Map<string, string>) => {
  if (value?.type !== 'CallExpression') {
    return;
  }
  const object = value.arguments.find((arg: any) => arg.type === 'ObjectExpression');
  for (const property of object?.properties ?? []) {
    const key = property.key?.name ?? property.key?.value;
    if (
      symbols.has(key) &&
      property.value?.type === 'ArrowFunctionExpression' &&
      property.value.body?.type === 'Identifier'
    ) {
      bindings.set(key, property.value.body.name);
    }
  }
};

const findSegmentBindings = (ctx: Rolldown.PluginContext, code: string, symbols: Set<string>) => {
  const bindings = new Map<string, string>();
  const ast = ctx.parse(code) as any;
  for (const node of ast.body) {
    if (
      (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') &&
      symbols.has(node.id?.name)
    ) {
      bindings.set(node.id.name, node.id.name);
    }
    if (node.type === 'ImportDeclaration') {
      for (const specifier of node.specifiers ?? []) {
        if (symbols.has(specifier.local?.name)) {
          bindings.set(specifier.local.name, specifier.local.name);
        }
      }
    }
    if (node.type !== 'VariableDeclaration') {
      continue;
    }
    for (const declaration of node.declarations) {
      if (symbols.has(declaration.id?.name)) {
        bindings.set(declaration.id.name, declaration.id.name);
      }
      findNamespaceBindings(declaration.init, symbols, bindings);
    }
  }
  return bindings;
};

const QWIK_OWNED_GROUP = {
  includeDependenciesRecursively: false,
  priority: Number.MAX_SAFE_INTEGER,
  minSize: 0,
  minModuleSize: 0,
  minShareCount: 1,
  maxSize: Infinity,
  maxModuleSize: Infinity,
};

/** Re-exported styles hold a live binding; only computed styles read imports on load. */
const isStylesValueSegment = (segment: SegmentAnalysis, code: string | null) =>
  STYLES_CTX_NAMES.has(segment.ctxName) && !!code && !isReExportSegment(code);
