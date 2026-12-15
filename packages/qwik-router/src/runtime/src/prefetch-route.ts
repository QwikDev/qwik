import { isBrowser, isDev } from '@qwik.dev/core';
import { ensureSlash } from '../../utils/pathname';
import { preloadRouteBundles } from './client-navigate';
import {
  fetchRouteLoaderData,
  getModuleRouteLoaders,
  hasSameListedSearch,
  isNoStoreLoader,
  type LoaderPrefetches,
  withListedSearch,
  wrapWithAbort,
} from './route-loaders';
import { findRouterConfig, getBasePathname, getRouterConfig } from './router-config';
import { getLayoutKeys, getNewLayoutKeys, loadRoute, matchRouteTree } from './routing';
import type { LoadedRoute, RouteData, RouteModule } from './types';
import { isSamePath, isSamePathname, toSafeRedirectUrl } from './utils';

type RouteCheck = { p?: string; r?: string; e?: Error } | 'reload';
const routeChecks = new Map<string, Promise<RouteCheck>>();
const loaderPrefetches = new Map<string, LoaderPrefetches>();

export const clearRoutePrefetches = () => {
  routeChecks.clear();
  loaderPrefetches.clear();
};

const loaderPrefetchKey = (url: URL, hash: string) =>
  `${hash}\n${getBasePathname()}\n${url.origin}${url.pathname}${url.search}`;

function take<T>(pending: Map<string, T>, key: string) {
  const request = pending.get(key);
  pending.delete(key);
  return request;
}

/** A click owns these requests even if the modules arrive later. */
export function fetchRouteData(url: URL, manifestHash: string | undefined, signal?: AbortSignal) {
  const hash = manifestHash || 'dev';
  const claimed = signal && take(loaderPrefetches, loaderPrefetchKey(url, hash));
  return {
    check: fetchRouteCheck(url, signal),
    // A click can overtake a hover while route modules load.
    load: (route: LoadedRoute, pageUrl = url, previous?: URL) =>
      !signal && isSamePath(url, location)
        ? undefined
        : prefetchLoaderData(route, pageUrl, hash, previous, claimed, signal),
  };
}

function fetchRouteCheck(url: URL, signal?: AbortSignal) {
  const skip = globalThis.__QWIK_ROUTER_SKIP_ROUTE_CHECK__;
  if (skip === true) {
    return;
  }
  const pathname = ensureSlash(url.pathname);
  if (skip) {
    const base = getBasePathname();
    const route = pathname.slice(base.length - 1);
    if (
      pathname.startsWith(base) &&
      skip.some((rule) =>
        rule.endsWith('/*') ? route.startsWith(rule.slice(0, -1)) : route === ensureSlash(rule)
      )
    ) {
      return;
    }
  }
  // With the origin, a pathname that starts with // cannot name another host.
  const path = `${url.origin}${pathname}q-route.json${url.search}`;
  let check = signal ? take(routeChecks, path) : routeChecks.get(path);
  if (!check) {
    check = fetch(path, {
      signal,
      redirect: 'manual',
      headers: { accept: 'application/json' },
    }).then(
      (response) =>
        response.ok
          ? response.json().catch((e) => (e?.name === 'SyntaxError' ? 'reload' : { e }))
          : 'reload',
      (e) => ({ e })
    );
    if (!signal) {
      routeChecks.set(path, check);
      check.then(() => {
        if (routeChecks.get(path) === check) {
          routeChecks.delete(path);
        }
      });
      preloadTarget(url, check);
    }
  } else if (signal) {
    check = wrapWithAbort(check, signal).catch((e) => ({ e }));
  }
  return check;
}

const preloadBundles = (routes: RouteData, url: URL, priority: number, currentUrl?: URL) => {
  const dest = matchRouteTree(routes, url.pathname);
  const current = matchRouteTree(routes, (currentUrl ?? location).pathname);
  const layouts = getNewLayoutKeys(getLayoutKeys(current.loaders), getLayoutKeys(dest.loaders));
  preloadRouteBundles('/' + dest.routeParts.join('/'), priority, layouts);
};

async function preloadTarget(url: URL, request: Promise<RouteCheck | undefined>) {
  try {
    const answer = await request;
    const target = answer && answer !== 'reload' && (answer.r || answer.p);
    if (!target) {
      return;
    }
    const dest = toSafeRedirectUrl(target, url);
    if (dest.origin !== location.origin || isSamePathname(url, dest)) {
      return;
    }
    const routes = findRouterConfig()?.routes;
    if (routes) {
      preloadBundles(routes, dest, 1);
    }
  } catch {
    // Invalid targets are handled on navigation.
  }
}

/**
 * Prefetch a route's JS bundles and optionally its loader data.
 *
 * Resolves the route from the trie to get the routeName (for the bundle graph preloader) and
 * `$loaders$` (for data prefetching). The bundle graph is keyed by route name (e.g.
 * `products/[id]/`), not by actual pathname (e.g. `products/123/`).
 *
 * @param url - The URL pathname to prefetch
 * @param prefetchData - Whether to prefetch loader data
 * @param priority - Preload priority of the route's bundles (0-1, default 0.8)
 * @param manifestHash - Build manifest hash for loader URLs (from `useDocumentHead().manifestHash`)
 * @param prefetchBundle - Whether to prefetch route JS bundles
 * @param currentUrl - The page the navigation leaves, when `location` already shows the new one
 */
export async function prefetchRoute(
  url: URL,
  prefetchData?: boolean,
  priority = 0.8,
  manifestHash?: string,
  prefetchBundle = true,
  currentUrl?: URL
) {
  if (!isBrowser || isDev) {
    return;
  }

  try {
    const { routes, cacheModules } = await getRouterConfig();

    if (prefetchBundle) {
      preloadBundles(routes, url, priority, currentUrl);
    }

    const requests = prefetchData && manifestHash ? fetchRouteData(url, manifestHash) : undefined;
    if (requests || priority === 1) {
      const loadedRoute = await loadRoute(routes, cacheModules, url.pathname);
      requests?.load(loadedRoute);
    }
  } catch {
    // Silently ignore prefetch errors
  }
}

/** Only a click hands its in-flight requests to the loader signals. */
export const prefetchLoaderData = (
  loadedRoute: LoadedRoute,
  url: URL,
  manifestHash: string,
  currentUrl?: URL,
  claimed?: LoaderPrefetches,
  signal?: AbortSignal
) => {
  const loaderPaths = loadedRoute.$loaderPaths$;
  if (!loaderPaths) {
    return;
  }
  // Another hover may start while the click loads the route modules.
  const key = loaderPrefetchKey(url, manifestHash);
  const pending = currentUrl ? take(loaderPrefetches, key) : loaderPrefetches.get(key);
  const prefetches: LoaderPrefetches = claimed ?? pending ?? new Map();
  const basePath = getBasePathname();
  for (const loader of getModuleRouteLoaders(loadedRoute.$mods$ as RouteModule[])) {
    // The route table names a loader by its QRL hash, the request by its id.
    const loaderPath = loaderPaths[loader.__id] || loaderPaths[loader.__qrl.getHash()];
    if (
      !loaderPath ||
      prefetches.has(loader) ||
      loader.__cacheControl === 'immutable' ||
      (!currentUrl && !loader.__blockSSR && isNoStoreLoader(loader.__id)) ||
      (currentUrl && hasSameListedSearch(currentUrl, url, loader.__search))
    ) {
      continue;
    }
    const prefetch =
      pending?.get(loader) ??
      fetchRouteLoaderData(loader.__id, loaderPath, manifestHash, {
        pageUrl: withListedSearch(url, loader.__search),
        basePath,
        signal,
      });
    prefetches.set(loader, prefetch);
    if (currentUrl) {
      prefetch.catch(() => {});
      continue;
    }
    loaderPrefetches.set(key, prefetches);
    const release = () => {
      if (loaderPrefetches.get(key) !== prefetches) {
        return;
      }
      prefetches.delete(loader);
      if (!prefetches.size) {
        loaderPrefetches.delete(key);
      }
    };
    prefetch.then(release, release);
    if (loader.__blockSSR) {
      preloadTarget(url, prefetch);
    }
  }
  return prefetches;
};
