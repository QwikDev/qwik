---
name: qwik-router
description: Use when modifying or reviewing Qwik Router code under packages/qwik-router, including runtime routing, buildtime route generation, middleware, adapters, SSG, markdown/MDX handling, or router tests.
---

# Qwik Router Development

## Source Map

- Runtime: `packages/qwik-router/src/runtime/src/`
- Buildtime route generation: `packages/qwik-router/src/buildtime/`
- Vite integration: `packages/qwik-router/src/buildtime/vite/`
- Middleware: `packages/qwik-router/src/middleware/`
- Adapters: `packages/qwik-router/src/adapters/`
- SSG: `packages/qwik-router/src/ssg/`
- Router e2e tests: `e2e/qwik-e2e/tests/qwikrouter/`

## Request Order

`resolveRequestHandlers()` runs a page's handlers in this order:

1. `checkCSRF()`, on a POST, PUT, PATCH or DELETE request, unless the app sets `checkOrigin: false`.
2. `jsonRequestWrapper()` and `serverErrorMiddleware()`, which catch what the later steps throw. The first
   answers a loader request with JSON, the second renders `error.tsx`.
3. Each plugin's middleware: `onRequest`, then `onGet`, `onPost`…
4. `runServerFunction()`. A `server$` request ends here, so no layout's middleware runs for it.
5. Each layout's middleware, then the page's. On a loader request, the page's only runs when the page has
   that loader.
6. `routeResolveHandler()`, `loaderHandler()` and `actionHandler()`. A `q-route.json` request, a loader
   request and an action request that wants JSON end here.
7. `fixTrailingSlash()`.
8. `actionsMiddleware()`, then `loadersMiddleware()`, which starts every loader at once.
9. `eTagMiddleware()`, then the render.

An endpoint skips `serverErrorMiddleware()` and step 4, and ends at step 6. Its `onGet`,
`onPost`… don't run for a `q-route.json` or a loader request.

## SPA Navigation Order

`goto()` in `qwik-router-component.tsx` runs these in order:

1. `beginNavigation()` drops a repeat of the in-flight navigation and calls the `usePreventNavigate$()`
   callbacks. It starts an MPA navigation to another origin, and only scrolls when the path and the query
   stay the same.
2. `preparePageNavigation()` adds the history entry before any `await`, or Safari on iOS skips it on Back.
   It renders `isNavigating`, then calls `prefetchRoute()`.
3. `loadNavigation()` loads the route's bundles, and sends the `q-route.json` request when no route, or only
   a dynamic one, matches. It submits the action, then starts the loaders without waiting for them.
4. `commitNavigation()` updates the document head and renders the page, in a view transition when the
   browser has them, then scrolls. `isNavigating` ends once the loaders settle.

After each `await`, compare `internalState.navCount` with its value from before: a newer navigation wins.

## Performance

Follow the Performance section of the `qwik-core` skill too, which covers the rest, such as round trips and
reactivity.

### Data Fetching

- **No waterfall.** Requests that don't need each other's answer start together. Hold each one with
  `holdRequest()`, and see which others wait for it: the `q-route.json` request, each `q-loader` request and
  the route's bundles.
- **Nothing is fetched twice.** Hover a link ten times then click it, navigate between two pages of one
  layout, and submit an action. A prefetch and its navigation must send the same URL.
- **Only what can have changed is fetched.** `search`, `eTag` and `cacheControl()` still avoid requests, and
  no page shows stale data.
- **A streamed loader holds back only what reads it.**

### Preloading

- **The bundles of the page to render go first,** ahead of those of the page that the user left.

### Bytes

- **A `q-loader` or `server$` answer holds only what the page reads.**
- **Each new kind of response is compressed, and sent only once.** Check its `Content-Encoding` and
  `Cache-Control` headers. What didn't change comes from the cache, or as a 304.

## Builds

- The client build puts the router's runtime in one `qwik-router` chunk
  (`buildtime/vite/router-chunk.ts`), and a page with a `<Link>` fetches it at load. Keep out of that
  group what no navigation, form or action runs, and what brings a large dependency, as `server$`
  does with the serializer.
- Resolve conditions for a deployed bundle belong in `ssr.resolve.conditions` (or the target
  environment's `resolve.conditions`): Vite 8 never applies top-level `resolve.conditions` to
  non-client environments. An explicit conditions list replaces Vite's defaults for the target, so
  re-include them alongside adapter-specific ones like `deno`: `module`, `development|production`,
  and `browser` for a webworker target or `node` for a Node one.
