import type { SerializationStrategy } from '@qwik.dev/core/internal';

/**
 * Build-time route trie node. Mirrors the runtime RouteData shape with the same key conventions
 * (`_W`, `_A`, lowercase static) plus the build-only `_files` metadata.
 *
 * During the filesystem walk, `_files` is populated. During codegen, `_L`, `_I`, `_G`, `_B`, `_4`,
 * `_E` are emitted as JS expressions.
 */
export interface BuildTrieNode {
  /** Parameter name (for `_W` and `_A` nodes) */
  _P?: string;
  /** Prefix for infix params (e.g. `pre` for `pre[slug]post`) — only on `_W` nodes */
  _0?: string;
  /** Suffix for infix params (e.g. `post` for `pre[slug]post`) — only on `_W` nodes */
  _9?: string;
  /** Rewrite target path (set by rewriteRoutes), e.g. '/about/' or '/blog/_W/' */
  _G?: string;
  /**
   * Set on a `{ source, destination }` rewriteRoutes source: `n` the destination's route name, `p`
   * the params its literal segments set, `a` shared params renamed to the rule's names.
   */
  _X?: { n: string; p?: Record<string, string>; a?: Record<string, string> };
  /** Source files at this directory level */
  _files: RouteSourceFile[];
  /** Children keyed by trie key (lowercase static, `_W`, `_A`, or `(groupName)`) */
  children: Map<string, BuildTrieNode>;
}

export interface RoutingContext {
  rootDir: string;
  opts: NormalizedPluginOptions;
  /** The route trie built from the filesystem walk */
  routeTrie: BuildTrieNode;
  /** Derived flat arrays (populated after trie walk for backward compat) */
  routes: BuiltRoute[];
  serverPlugins: BuiltServerPlugin[];
  layouts: BuiltLayout[];
  entries: BuiltEntry[];
  serviceWorkers: BuiltEntry[];
  menus: BuiltMenu[];
  frontmatter: Map<string, FrontmatterAttrs>;
  diagnostics: Diagnostic[];
  target: 'ssr' | 'client' | undefined;
  dynamicImports: boolean;
  isDirty: boolean;
  activeBuild: Promise<void> | null;
}

export type Yaml = string | number | boolean | null | { [attrName: string]: Yaml } | Yaml[];

export interface FrontmatterAttrs {
  [attrName: string]: Yaml;
}

export interface Diagnostic {
  type: 'error' | 'warn';
  message: string;
}

export interface RouteSourceFile extends RouteSourceFileName {
  dirPath: string;
  dirName: string;
  filePath: string;
  fileName: string;
}

export interface RouteSourceFileName {
  type: RouteSourceType;
  /** Filename without the extension */
  extlessName: string;
  /** Just the extension */
  ext: string;
}

export type RouteSourceType = 'route' | 'layout' | 'entry' | 'menu' | 'service-worker';

export interface BuiltRoute extends ParsedPathname {
  /** Unique id built from its relative file system path */
  id: string;
  /** Local file system path */
  filePath: string;
  ext: string;
  /** URL Pathname */
  pathname: string;
  layouts: BuiltLayout[];
}

export interface BuiltServerPlugin {
  /** Unique id built from its relative file system path */
  id: string;
  /** Local file system path */
  filePath: string;
  ext: string;
}

export interface ParsedPathname {
  routeName: string;
  pattern: RegExp; // TODO(misko): duplicate information from `routeName` refactor to normalize
  paramNames: string[]; // TODO(misko): duplicate information from `routeName` refactor to normalizehttps://github.com/QwikDev/qwik/pull/4954
  segments: PathnameSegment[];
}

export type PathnameSegment = PathnameSegmentPart[];

export interface PathnameSegmentPart {
  content: string;
  dynamic: boolean;
  rest: boolean;
}

export interface BuiltLayout {
  filePath: string;
  dirPath: string;
  id: string;
  layoutType: 'top' | 'nested';
  layoutName: string;
}

export interface BuiltEntry extends ParsedPathname {
  id: string;
  chunkFileName: string;
  filePath: string;
}

export interface BuiltMenu {
  pathname: string;
  filePath: string;
}

export interface ParsedMenuItem {
  text: string;
  href?: string;
  items?: ParsedMenuItem[];
}

/** @public */
export interface RewriteRouteOption {
  prefix?: string;
  paths: Record<string, string>;
  exclude?: string[];
}

/** @public */
export interface RewriteRule {
  /** The URL to match, in route syntax relative to the base path: `/artists/[name]/chords/` */
  source: string;
  /**
   * The page route that renders it. A `[param]` takes the source's value; a literal segment where
   * the route has a param sets that param: `/artist-page/chords/[name]/` for
   * `artist-page/[view]/[name]`.
   */
  destination: string;
}

/** @public */
export interface PluginOptions {
  /** Directory of the `routes`. Defaults to `"src/routes"`. */
  routesDir?: string;
  /** Directory of the `server plugins`. Defaults to `routesDir`. */
  serverPluginsDir?: string;
  /**
   * The base pathname is used to create absolute URL paths up to the `hostname`, and must always
   * start and end with a `/`. Defaults to `"/""`.
   */
  basePathname?: string;
  /**
   * Ensure a trailing slash ends page urls. Defaults to `true`. (Note: Previous versions defaulted
   * to `false`).
   */
  trailingSlash?: boolean;
  /** Enable or disable MDX plugins included by default in qwik-router. */
  mdxPlugins?: MdxPlugins;
  /** MDX Options https://mdxjs.com/ */
  mdx?: any;
  /**
   * Extend the `platform` object in RequestEvent, which can be used to e.g. mock Cloudflare
   * bindings.
   *
   * This only works in **dev mode** and only when using the in-process Vite dev server middleware
   * (the default).
   */
  platform?: Record<string, unknown>;
  /**
   * URLs served by another route, known at build time, so server and client both render the target
   * and a client navigation never asks the server where the URL goes (`q-route.json`).
   *
   * - `{ prefix, paths }` renames path segments, for every route that has them (translated URLs).
   * - `{ source, destination }` serves one URL pattern with a page route. Loader data is still
   *   requested under the visible URL, so the destination's middleware (plugins and its layouts)
   *   runs for it as on a page load. Layouts on the source path don't.
   */
  rewriteRoutes?: (RewriteRouteOption | RewriteRule)[];
  /** The serialization strategy for route loaders. Defaults to `auto`. */
  defaultLoadersSerializationStrategy?: SerializationStrategy;
  /**
   * Enable strict mode for route loaders and actions by default.
   *
   * When true:
   *
   * - Loaders without an explicit `search` option act as if `search: []` — they only re-fetch when
   *   the route path changes and ignore all URL search params.
   * - Actions without an explicit `invalidate` option act as if `invalidate: []` — they don't re-run
   *   any loaders after completion.
   *
   * Individual loaders/actions can override this by specifying `search` or `invalidate` explicitly.
   *
   * Defaults to `true`.
   */
  strictLoaders?: boolean;
  /**
   * Resolve middleware `rewrite()` targets on client navigation.
   *
   * A `rewrite()` made by middleware (e.g. a database lookup that maps `/articles/some-title` to
   * `/articles/7777`) only happens on the server, so the client can't tell which route to render
   * for the original URL. When true, a client navigation to a URL that has no page, only matches a
   * dynamic or wildcard route, or matches a route without a component, first asks the server
   * (`q-route.json`) where the URL finally routes to, then renders that route while keeping the
   * original URL. Costs one extra request for those navigations.
   *
   * Rewrites the URL alone decides don't need it: declare them in `rewriteRoutes`. When false, a
   * navigation to a page without a component (an `index.tsx` whose `onGet` redirects) does a full
   * page load.
   *
   * Defaults to `true`.
   */
  serverRewrites?: boolean;
}

export interface MdxPlugins {
  remarkGfm: boolean;
  rehypeSyntaxHighlight: boolean;
  rehypeAutolinkHeadings: boolean;
}

export type NormalizedPluginOptions = Omit<Required<PluginOptions>, 'trailingSlash'>;

export interface MarkdownAttributes {
  [name: string]: string;
}
