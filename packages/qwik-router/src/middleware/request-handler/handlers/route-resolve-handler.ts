import { getRouterConfig } from '../../../runtime/src/router-config';
import { matchRouteTree } from '../../../runtime/src/routing';
import type { LoadedRoute } from '../../../runtime/src/types';
import type { RequestEvent, RequestHandler } from '../types';
import { IsQRoute } from '../request-path';

/**
 * Answers `q-route.json` requests with the pathname the URL finally routes to, after any
 * `rewrite()`. It sits after the plugins and route middleware, so a rewrite has already re-resolved
 * the route by the time it runs. Lets the client load a rewrite target it can't match by itself.
 * For a declared rewrite it answers with the destination, for a client built before the rule.
 *
 * The response carries the headers set so far, so a middleware can make a rewrite cacheable with
 * `cacheControl()` / `headers.set('Cache-Tag', ...)` before `throw rewrite(...)`.
 */
export function routeResolveHandler(route: LoadedRoute): RequestHandler {
  return async (requestEv: RequestEvent) => {
    if (!requestEv.sharedMap.has(IsQRoute) || requestEv.headersSent || requestEv.exited) {
      return;
    }
    if (route.$rewritten$) {
      // The older client matches the pathname we answer. If another page wins there, make it reload.
      const { routes } = await getRouterConfig();
      const pageAt = (pathname: string) => matchRouteTree(routes, pathname).loaders.at(-1);
      if (pageAt(route.$rewritten$) !== pageAt(requestEv.url.pathname)) {
        throw requestEv.redirect(302, requestEv.url.pathname);
      }
    }
    // Caching is up to the middleware that rewrites (cacheControl(), Cache-Tag, ...), same as for
    // loaders: private unless it said otherwise.
    if (!requestEv.headers.has('Cache-Control')) {
      requestEv.cacheControl('private');
    }
    requestEv.json(200, { p: route.$rewritten$ ?? requestEv.url.pathname });
  };
}
