# Router words

The words for Qwik Router in test names, plans, PR descriptions and issues.

- Routes and navigation: [route](#route), [SPA navigation](#spa-navigation),
  [MPA navigation](#mpa-navigation), [full page reload](#full-page-reload),
  [SPA refresh](#spa-refresh),
  [the browser's Back button](#the-browsers-back-button-the-browsers-forward-button),
  [`<Link>`](#link), [hovering a `<Link>`](#hovering-a-link), [`nav()`](#nav-usenavigate),
  [`useLocation()`](#uselocation-isnavigating), [`usePreventNavigate$`](#usepreventnavigate)
- Server: [`q-route.json`](#q-routejson), [`routeLoader$`](#routeloader),
  [`q-loader` request](#q-loader-request), [`routeAction$` and `<Form>`](#routeaction-and-form),
  [`server$`](#server), [middleware](#middleware-onrequest-onget-onpost),
  [`redirect()`, `error()`, `rewrite()`](#redirect-error-rewrite), [`cacheControl`](#cachecontrol)

## Routes and navigation

### route

A URL path the router serves from a folder under `src/routes/`: its `index.tsx` page, or an
endpoint.

- Say: route; the /product/ route; a route with a blocking `routeLoader$`; navigating to /product/.
- Avoid: page, when it means the route; target route; destination; prepared page.
- Example:
  `WHEN navigating to a route whose blocking routeLoader$ has not answered THEN the current route stays on screen`

### SPA navigation

The router shows the next route in the same document: after a `<Link>` click, `nav()`, a `<Form>`
submit that redirects, or the browser's Back or Forward button between such routes.

- Say: SPA navigation.
- Avoid: client-side navigation, soft navigation, client routing.

### MPA navigation

The browser loads the next route as a new HTML document: after a plain `<a>` click, a
`<Form reloadDocument>` submit, any navigation with JavaScript off, or when the router hands a
navigation over to the browser.

- Say: MPA navigation.
- Avoid: hard navigation, loads the page from the server; full page reload, which loads the
  current URL again.
- Example: `WHEN the q-route.json request for /item/1/ answers HTML THEN an MPA navigation opens /item/1/`

### full page reload

The browser loads the current URL again as a new HTML document: its reload button,
`location.reload()`, or `page.reload()` in a test.

- Say: full page reload; reloading /product/.
- Avoid: refresh; reload for `nav()` or `<Link reload>`, which is an SPA refresh; MPA navigation,
  which goes to a URL as a new document.

### SPA refresh

`nav()` with no URL, or a click on a `<Link reload>`: the router runs the route's middleware and
`routeLoader$`s again, in the same document.

- Say: SPA refresh; `nav()` with no URL.
- Avoid: reload on its own; forced navigation.

### the browser's Back button, the browser's Forward button

A step back or forward in the history (`page.goBack()`, `page.goForward()`, `nav(-1)`).

- Say: the browser's Back button; going back two pages, for `history.go(-2)`.
- Avoid: Back on its own; popstate; "Back" in quotes, since quotes mean a label on the page.

### `<Link>`

The router's link component. Its props include `reload`, `replaceState`, `scroll`, `prefetchData`
and `prefetchBundles`.

- Say: `<Link>`, with its brackets; the "Products" `<Link>`; a plain `<a>` for the HTML element.
- Avoid: link, Link without brackets, anchor.

### hovering a `<Link>`

The pointer moves onto a `<Link>`. With the default `prefetchData="intent"`, the router fetches the
next route's data before the click.

- Say: hovering a `<Link>`, then clicking it.
- Avoid: prefetch as the name of a flow; intent.

### `nav()`, `useNavigate()`

`useNavigate()` returns `nav`. `nav('/product/')` starts an SPA navigation, `nav()` an SPA refresh,
and `nav(-1)` goes back.

- Say: `nav('/product/')`; `nav()` with no URL.
- Avoid: navigate(), goto, router.push.

### `useLocation()`, `isNavigating`

`useLocation()` returns the route's `url`, `params`, `prevUrl` and `isNavigating`, which stays true
while an SPA navigation runs.

- Say: `useLocation()`; `isNavigating`; while the next route loads.
- Avoid: route state, location store, pending navigation, in-flight navigation, settling.

### `usePreventNavigate$`

Registers a callback that can stop a navigation or ask the user first. For a full page reload or
an MPA navigation, it has to answer at once, and the browser asks the user with its own
beforeunload dialog.

- Say: `usePreventNavigate$`; `usePreventNavigate$` blocks the navigation.
- Avoid: guard, navigation guard, blocker.

## Server

### `q-route.json`

The request that asks the server where a URL routes to, once middleware has redirected or rewritten
it. The server answers `{ p: '/target/' }`.

- Say: `q-route.json`; the `q-route.json` request for /product/.
- Avoid: route check, server check, route resolution.
- Example:
  `WHEN the q-route.json request for /sign-in/ answers { p: '/orders/' } THEN Orders shows at /sign-in/`

### `routeLoader$`

Server code that loads a route's data. Components read it through the hook it returns. Name its kind
when it matters:

- **blocking `routeLoader$`**: the default. SSR waits for it, so its `redirect()` or `error()`
  decides the response.
- **streamed `routeLoader$`**: `blockSSR: false`. The route shows without waiting for it, and a read
  of its value waits for it. The docs call it a background loader.

- Say: `routeLoader$`; blocking `routeLoader$`; streamed `routeLoader$`; the product `routeLoader$`.
- Avoid: loader on its own, data loader, background loader, non-blocking loader.
- Example:
  `WHEN navigating to a route with a streamed routeLoader$ THEN the route shows before the routeLoader$ answers`

### `q-loader` request

The request the client sends for one `routeLoader$`'s data:
`<route path>/q-loader-<id>.<manifest hash>.json`.

- Say: the `q-loader` request for the product `routeLoader$`.
- Avoid: loader request, data request, q-data.

### `routeAction$` and `<Form>`

`routeAction$` defines server code that a `<Form>` submit or `action.submit()` runs.
`action.isRunning` stays true until it answers.

- Say: `routeAction$`; submitting the `<Form>`; clicking "Save"; `action.submit()`.
- Avoid: posts, dispatches, server action; Form without brackets.

### `server$`

A function that runs on the server, which client code calls like any async function.

- Say: `server$` function.
- Avoid: RPC, endpoint, server action.

### middleware: `onRequest`, `onGet`, `onPost`

Functions a route or a layout exports to handle its requests before the route renders.

- Say: the /admin layout's `onRequest`; middleware that redirects to /login/.
- Avoid: hook, interceptor, guard.

### `redirect()`, `error()`, `rewrite()`

What middleware and `routeLoader$`s throw to send the user to another URL, answer with an error
status, or serve another route under the same URL.

- Say: throws `redirect(302, '/login/')`; throws `error(403)`; a rewrite to /target/.

### `cacheControl`

Two APIs: the `RequestEvent` method that sets `Cache-Control` on a response, and the `routeLoader$`
option for its data. Say which one.

- Say: `cacheControl()` in `onGet`; the `routeLoader$`'s `cacheControl: 'immutable'`.
