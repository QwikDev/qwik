# Qwik Router Architecture

This document describes how a request flows through Qwik Router, from initial server
hit through SSR, and then how SPA navigation and RPC work on the client.

## 1. Request Entry — Middleware Chain

Every request enters through a platform adapter (Cloudflare, Node, Deno, etc.) which
calls `requestHandler(serverRequestEv, opts)`.

### Route Resolution

1. The build-time generated `@qwik-router-config` provides the route trie, server
   plugins, caching options, and base pathname. The server entry imports it, which
   registers it with the runtime; the runtime reads it through `getRouterConfig()`
   and the client loads it as a lazy chunk.
2. `loadRoute(routes, cacheModules, pathname)` walks the trie to find the matching
   route. Trie nodes encode layouts (`_L`), pages (`_I`), params (`_W`/`_A`),
   loader hashes (`_R`), menus (`_N`), and error/404 modules (`_E`/`_4`).
3. `resolveRequestHandlers(...)` builds the ordered handler chain.

### The Handler Chain (in order)

| Handler                 | Description                                               |
| ----------------------- | --------------------------------------------------------- |
| jsonRequestWrapper      | wraps redirects/errors as JSON for loader/action fetches  |
| serverErrorMiddleware   | catches ServerError, swaps to error module, re-renders    |
| csrfCheck               | POST/PUT/PATCH/DELETE origin check                        |
| serverPlugins.onRequest | global plugin middleware                                  |
| routeModules.onRequest  | per-route middleware (layouts + page)                     |
| loaderHandler           | serves individual loader JSON (q-loader-\*.json requests) |
| actionHandler           | processes ?qaction= JSON requests                         |
| runServerFunction       | handles ?qfunc= RPC calls (server$)                       |
| fixTrailingSlash        | enforces trailing slash policy                            |
| actionsMiddleware       | runs action for form POST (progressive enhancement)       |
| loadersMiddleware       | runs ALL loaders in parallel via Promise.all              |
| eTagMiddleware          | checks/sets ETag, returns 304 if matched                  |
| renderQwikMiddleware    | the SSR renderer                                          |

### Request Recognition

The request handler recognizes special URL patterns:

- `q-loader-{id}.{hash}.json` → individual loader data fetch (strips suffix from URL
  so middleware sees the clean route path)
- `?qaction={id}` → action invocation
- `?qfunc=` → server$ RPC call

### RequestEvent

Each request gets a `RequestEventInternal` that provides `url`, `params`, `headers`,
`cookie`, `sharedMap`, and methods like `next()`, `redirect()`, `error()`, `json()`,
`send()`. The `sharedMap` serves as a per-request blackboard for passing data between
middleware, loaders, actions, and the renderer.

Key sharedMap entries:

- `@routeLoaderValues` — pre-computed loader return values
- `@routeLoaderState` — reactive AsyncSignal instances
- `@loaderPathsStore` — RouteLoaderCtx store
- `@actionResult` — action return value (for progressive enhancement)

On Node-like runtimes, `AsyncLocalStorage` wraps request execution so
`getRequestEvent()` works from any async context without threading.

## 2. Loaders — `routeLoader$`

### Server Execution

During SSR, `loadersMiddleware` runs **all** loaders for the matched route in parallel
via `Promise.all`. Each loader QRL is called with the `RequestEvent`. Results are
stored in `sharedMap['@routeLoaderValues']`.

### Client Fetch

The router keeps one `ComputedSignal` per active loader ID in `router.loaderSignals`.
`RouteStateContext` exposes the same map to components. Each page keeps its own
`Map<string, Promise<LoaderResponse>>` in `page.loaders`. Components and the
document head can read a loader without starting another request.

The signal uses its injected SSR value or a prepared request when available.
A refresh reads the page URL and route path without tracking them and fetches
`{basePath}{routePath}/q-loader-{id}.{manifestHash}.json`.

### Route Loader Context

`RouteLoaderCtx` shares `loaderPaths` and the manifest hash used for loader
requests. On the client, `router.pending` lets loaders check for a pending
destination, `goto()` follows redirects and `onValue()` refreshes the head.

`prepareRouteLoaders()` starts the destination's blocking requests while the
visible page can still refresh its own data. A newer navigation cancels the
preparation and takes precedence over late redirects from the visible page.

Once the destination's data and head are ready, `commitPageLoaders()` updates
shared loaders and creates signals for new loaders. Shared layouts keep the
signals their tasks and handlers already hold. After the render,
`finalizePageLoaders()` disposes loaders that left the route. Until then the
outgoing components can still find their signals without starting another fetch.

### `ensureRouteLoaderSignals`

Scans route modules for loader exports, creates signals for any missing from
`loaderSignals`, and returns the list.

### `setLoaderSignalValue`

Injects a pre-computed value into a loader signal without fetching. `useQwikRouter`
uses it during SSR to seed loader signals with the values the middleware computed.

## 3. SSR — Server-Side Rendering

### `useQwikRouter` — The Root Hook

Called once at the root component during SSR. Sets up all reactive state:

1. Reads `env = useQwikRouterEnv()` — the `QwikRouterEnvData` from server data,
   containing `loadedRoute`, `loaderValues`, `response`, `params`, `routeLoaderCtx`.
2. Creates the loader signal map and reactive state for `routeLocation`, `documentHead`, `content`,
   `contentInternal`, `actionState`, `httpStatus`.
3. Calls `ensureRouteLoaderSignals` to create loader signals, then
   `setLoaderSignalValue` for each pre-computed loader value.
4. Provides all contexts (`RouteStateContext`, `RouteLocationContext`,
   `DocumentHeadContext`, etc.).

### Route Loading & State Setup

On the server, `useQwikRouter` initializes the route from `env.loadedRoute` and
`env.response`, starts loaders and resolves the document head.

On the client, `router.current` holds the last committed `Page`. It keeps the
public URL, rewrite target, loader requests, and response used to resolve the
head. The server's route modules are not serialized. After resume the router
can load them using the rewrite target or the public pathname.

`router.pending` tracks a navigation across redirects. The visible page keeps
its requests and actions until the pending navigation commits. `loadNavigation`
loads the modules, checks the server's answer and prepares the destination's
loaders. It handles blocking errors and redirects before creating the next `Page`.
The router resolves the head against the prepared page and checks that the
navigation is still current before it commits.

### Navigation Commit

1. **Scroll setup:** finds scroller element, sets up `__q_scroll_restore__` callback.
2. **SPA init:** calls `initializeSPA(goto, scrollEl)` (one-time setup).
3. **View transition (opt-in):** when `viewTransition` is enabled, calls
   `startViewTransition({ update: navigate, types })`; otherwise `navigate()` runs
   directly. The update callback finishes any remaining history changes.
   It sets `router.current` and gives the loader signals their prepared requests.
   This releases any redirecting loader waiting on navigation preparation.
   The router waits for blocking signals to reflect the new values before
   updating the head, outlet, location and action. After the render, it sets
   `q:route` and releases the previous page's unused loaders.
4. After the transition, the router saves scroll state and enables scroll tracking.
   Once the remaining loaders settle, it resolves the navigation promise and
   clears `isNavigating` unless a form submitted during that wait is still running.

An interrupted preparation leaves the committed page in place. If a route
check fails, the router restores the history entry for that page. Once a
navigation starts rendering, its destination already owns the route.

### Head Resolution — `resolveHead`

Iterates content modules (layouts → page), collecting `routeConfig` / `head` exports.
Object configs are merged immediately; function configs are collected and called in
inner-before-outer order. Each function receives a `ResolveSyncValue` that reads
loader signals and action data. While preparing the next page, the head reads
the destination's requests. Reading a pending value throws
a promise. The router retries head resolution when it settles. If head resolution
fails on the client, the router logs the error and keeps the previous head.

### Server Data Assembly

`getQwikRouterServerData(requestEv)` assembles the payload passed to Qwik's
`render()`:

```ts
{
  url, requestHeaders, locale, nonce,
  containerAttributes: { 'q:route': routeName },
  qwikrouter: {
    routeName, ev, params, loadedRoute,
    routeLoaderCtx, loaderValues,
    response: { status, statusMessage, action, actionResult, formData }
  }
}
```

## 4. Actions — `routeAction$`

### Defining an Action

`routeActionQrl(actionQrl, ...validators)` creates an `ActionInternal` with a stable
`__id` hash. When used in a component, it returns an `ActionStore` with a `.submit()`
method. A server-rendered action restores its form data and result on the
submitting page.

### Client-Side Action Flow

1. `action.submit(input)` passes the submission to `runAction` on `router.current`.
2. If the next page is still preparing its data, the action cancels the
   navigation. The current page keeps its modules and loaders.
3. `submitAction(action, page.url)` posts FormData or JSON to the public URL
   with `qaction={id}` and `Accept: application/json`. Even after a rewrite,
   the action needs no new route check.
4. The POST settles the caller's promise even if a navigation or another
   submission has since taken over. Only the current submission may redirect
   or update the page.
5. The page stores the accepted response. `refreshPageLoaders` forces a refresh
   for the returned `loaderHashes`, or all page loaders if the field is absent.
   The router recomputes the head with the action result.

### Server-Side Action Execution

**JSON path** (`actionHandler`): For `Accept: application/json` requests:

1. Find action by ID, parse body, run validators, call QRL.
2. If `action.__invalidate` is set, return the hashes in `loaderHashes` for client refetch.
3. Otherwise, return no loader values. The client invalidates all current route loaders unless
   `__STRICT_LOADERS__` is enabled, in which case the response includes an empty hash list.

**Progressive enhancement** (`actionsMiddleware`): For form POST without JS:

1. Run the action, store result in `sharedMap['@actionResult']`.
2. Proceed to loaders + SSR render. The page renders with the action result available.

### `globalAction$`

Registers in `globalThis._qwikActionsMap` so the action can be resolved without being
exported from a route module. Useful for shared actions across routes.

## 5. SPA Navigation

### Early SPA Setup — `spa-init.ts`

A QRL event handler that qwikloader runs on page load (`qcinit`), before any router
task runs on the client. Sets up:

- `popstate` listener → resolves `RouteNavigateContext` from the DOM container and
  calls `nav(location.href, { type: 'popstate' })`.
- History patching → `pushState`/`replaceState` always embed `_qRouterScroll` state.
- Click handler → intercepts same-page anchor links.
- Scroll debounce → saves scroll position to history state every 200ms.
- Visibility change → commits scroll state on tab hide (for BFCache).

Once `window._qRouterSPA` is set (by `initializeSPA` in `commitNavigation`), these
early handlers are removed and replaced by the full router handlers.

### `goto` — The Navigate Function

`goto(path, opt)` is provided as `RouteNavigateContext`. During preparation,
duplicate clicks and hash links use `router.pending.target.route`.
`routeLocation` changes after the new page's blocking signals settle.

1. **Same-page navigation** preserves the guard on a repeated click for a pending
   destination. A hash change preserves a pending redirect's guard. If Back is
   waiting for a guard, returning to the visible page with Forward or a hash link
   supersedes that guard. Hash changes update history and scroll immediately, and
   update `routeLocation.url` and the head only for the visible page. Redirects
   and forced reloads continue below.
2. **Navigation guards** run before a page change or reload. The router awaits
   any registered `usePreventNavigate$` callbacks. Adding or removing a guard
   cancels the pending attempt and the router ignores late answers. A retry
   asks the guards on the new page. If a guard blocks Back or Forward or throws
   during either, the router restores the previous history position and reports
   any thrown error through `useLocation().error`. Restoring history after a
   failed route check leaves a newer confirmation pending.
   A navigation waiting for its redirect to pass this check enters `redirecting`.
   If a newer attempt supersedes the check and is blocked, the router abandons
   the redirect and restores the visible page. Ordinary loads can still finish.
3. **Numeric navigation** calls `history.go(n)`.
4. **Cross-origin navigation** assigns `location.href = dest.href`.
5. **Page navigation** sets `router.pending`, saves scroll, pushes history
   and prefetches route bundles. Its promise resolves after commit.

### View Transitions

`startViewTransition({ types, update })` wraps the View Transition API:

- Tries typed API first (Chrome 125+), falls back to untyped (Chrome 111+).
- Dispatches `qviewtransition` custom event for external listeners.
- Returns `transition.ready` promise.
- If no View Transition API: calls `update()` directly.

### Navigation Timeline

```
goto(url)
  ├─ Check navigation guards
  ├─ Start route check, save scroll and update history for links
  ├─ loadNavigation
  │    ├─ Load modules and check the server response
  │    ├─ prepareRouteLoaders
  │    ├─ Handle blocking request failures and redirects
  │    └─ Resolve the destination's head and recheck navigation ownership
  └─ commitNavigation
       ├─ Set up scroll restoration and initialize SPA handlers
       ├─ Commit inside the optional view transition
       │    ├─ Update history if needed
       │    ├─ Set the current page and wait for blocking loader signals
       │    ├─ Update the head, outlet and location
       │    └─ Wait for rendering and release unused loaders
       └─ Restore scroll, run deferred effects and settle navigation
```

### Stale-by-Default Contract

The router can render while non-blocking loaders are still fetching.
When a signal refreshes, `invalidate()` keeps its previous value readable
until the new data arrives. Reading a signal with no value yet throws its
computation promise. The component waits for the data and the router waits
in `_waitUntilRendered()` until that render finishes.

A `<Pending>` fallback can appear before the render finishes. If another
navigation keeps that loader and its request inputs, it takes over the
in-flight request from the rendering page.

## 6. Context IDs

`useQwikRouter` provides the root contexts.

| ID      | Name                       | Type                            |
| ------- | -------------------------- | ------------------------------- |
| `qr-s`  | `RouteStateContext`        | `RouteLoaderState`              |
| `qr-lc` | `RouteLoaderCtxContext`    | `RouteLoaderCtx` store          |
| `qr-l`  | `RouteLocationContext`     | `RouteLocation` store           |
| `qr-n`  | `RouteNavigateContext`     | `goto` function                 |
| `qr-a`  | `RouteActionContext`       | `Signal<RouteActionValue>`      |
| `qr-h`  | `DocumentHeadContext`      | `ResolvedDocumentHead` store    |
| `qr-c`  | `ContentContext`           | `ContentState` (headings, menu) |
| `qr-ic` | `ContentInternalContext`   | `Signal<ContentStateInternal>`  |
| `qr-hs` | `HttpStatusContext`        | `Signal<HttpStatus>`            |
| `qr-ar` | `RouteActionRunnerContext` | `goto` function                 |
