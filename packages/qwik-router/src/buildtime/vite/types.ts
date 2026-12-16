import type { CompileOptions } from '@mdx-js/mdx';
import type {
  BuiltinsWithOptionalParams as SVGOBuiltinPluginsWithOptionalParams,
  Config as SVGOConfig,
} from 'svgo';
import type { Plugin as VitePlugin } from 'vite';
import type { MdxTransform } from '../markdown/mdx';
import type { RoutingContext, BuiltEntry, BuiltRoute, MdxPlugins, PluginOptions } from '../types';

/** @public */
export interface ImageOptimizationOptions {
  jsxDirectives?: {
    quality?: `${number}`;
    format?: 'webp' | 'avif' | 'png';
    w?: string;
    h?: string;
    [key: string]: string | undefined;
  };
  svgo?: Pick<SVGOConfig, 'floatPrecision' | 'multipass' | 'plugins'> & {
    defaultPresetOverrides?: SVGOBuiltinPluginsWithOptionalParams['preset-default']['overrides'];
    prefixIds?: SVGOBuiltinPluginsWithOptionalParams['prefixIds'] | false;
  };
  enabled?: boolean | 'only-production';
}
/**
 * @deprecated Use `QwikRouterVitePluginOptions` instead. Will be removed in V3
 * @public
 */
export type QwikCityVitePluginOptions = QwikRouterVitePluginOptions;

/** @public */
export interface QwikRouterVitePluginOptions extends Omit<PluginOptions, 'basePathname'> {
  mdxPlugins?: MdxPlugins;
  mdx?: MdxOptions;
  platform?: Record<string, unknown>;
  imageOptimization?: ImageOptimizationOptions;
  /**
   * List paths in `skippableServerChecks` to skip `q-route.json` during SPA navigation and data
   * prefetch. By default, all routes are checked. Paths are relative to the app base and trailing
   * slashes are optional. `/docs/*` matches `/docs` and its descendants. Use `['/*']` for all
   * routes.
   *
   * Matching routes skip the check even if a page or layout exports middleware or a blocking
   * loader. Keep checks enabled if navigation relies on a guard, redirect or rewrite from page,
   * layout, plugin or external middleware. SSR, loader and action requests are unaffected.
   */
  spa?: { skippableServerChecks?: string[] };
  /** Whether to use static imports for route modules (layout and index files). Defaults to `false`. */
  staticImportRoutes?: boolean;
  /**
   * Qwik is an SSR first framework. This means that Qwik requires either SSR or SSG. In Vite dev
   * mode the dev SSR server is responsible for rendering and pausing the application on the
   * server.
   *
   * Under normal circumstances this should be on, unless you have your own dev SSR server setup and
   * wish to disable this one.
   *
   * Default: true
   */
  devSsrServer?: boolean;
  /**
   * Maximum number of SSR-rendered pages to keep in the in-memory cache. Set to 0 to disable.
   *
   * Default: 50
   */
  ssrCacheSize?: number;
}

/** @public */
export type MdxOptions = CompileOptions;

/** @deprecated Not being used anywhere. Will be removed in V3. */
export interface PluginContext {
  buildCtx: RoutingContext | null;
  rootDir: string;
  cityPlanCode: string | null;
  mdxTransform: MdxTransform | null;
}

type P<T> = VitePlugin<T> & { api: T };

/** @public */
export interface QwikRouterPlugin extends P<QwikRouterPluginApi> {
  name: 'vite-plugin-qwik-router';
}

/**
 * @deprecated Use `QwikRouterPlugin` instead. Will be removed in V3
 * @public
 */
export type QwikCityPlugin = QwikRouterPlugin;

/** @public */
export interface QwikRouterPluginApi {
  getBasePathname: () => string;
  getRoutes: () => BuiltRoute[];
  getServiceWorkers: () => BuiltEntry[];
  /**
   * Hand the adapter's SSG include/exclude patterns to the router so the production server route
   * plan can drop fully-prerendered, server-free routes. Called by the SSG adapter.
   *
   * @internal
   */
  _setSsgRoutes?: (include: string[] | undefined, exclude: string[] | undefined) => void;
}

/**
 * @deprecated Use `QwikRouterPluginApi` instead. Will be removed in V3
 * @public
 */
export type QwikCityPluginApi = QwikRouterPluginApi;
