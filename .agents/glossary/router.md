# Router words

### route

✅ route; /product/; the /product/ route
❌ page; destination; target route; prepared page

### SPA navigation

✅ SPA navigation
❌ client-side navigation; soft navigation; client routing

### MPA navigation

✅ MPA navigation
❌ hard navigation; loads the page from the server; full page reload

### full page reload

✅ full page reload; reloading /product/
❌ refresh; MPA navigation; reload for `nav()` or `<Link reload>`

### SPA refresh

✅ SPA refresh; `nav()` with no URL; `<Link reload>`
❌ reload; forced navigation

### the browser's Back button

✅ the browser's Back button; the browser's Forward button; going back two pages
❌ Back; "Back"; popstate

### `<Link>`

✅ `<Link>`; the "Products" `<Link>`; a plain `<a>`
❌ link; Link; anchor

### hovering a `<Link>`

✅ hovering a `<Link>`, then clicking it
❌ prefetch, as the name of a flow; intent

### `nav()`

✅ `nav('/product/')`; `nav()` with no URL; `useNavigate()`
❌ navigate(); goto; router.push

### `useLocation()`

✅ `useLocation()`; `isNavigating`; while the next route loads
❌ route state; location store; pending navigation; in-flight navigation; settling

### `usePreventNavigate$`

✅ `usePreventNavigate$`; `usePreventNavigate$` blocks the navigation
❌ guard; navigation guard; blocker

### `q-route.json`

✅ `q-route.json`; the `q-route.json` request for /product/
❌ route check; server check; route resolution

### `routeLoader$`

✅ `routeLoader$`; blocking `routeLoader$`; streamed `routeLoader$` (`blockSSR: false`)
❌ loader; data loader; background loader; non-blocking loader

### `q-loader` request

✅ the `q-loader` request for the product `routeLoader$`
❌ loader request; data request; q-data

### `routeAction$`

✅ `routeAction$`; submitting the `<Form>`; clicking "Save"; `action.submit()`
❌ posts; dispatches; server action; Form

### `server$`

✅ `server$` function
❌ RPC; endpoint; server action

### middleware

✅ middleware; the /admin layout's `onRequest`; `onGet`
❌ hook; interceptor; guard

### `cacheControl`

✅ `cacheControl()` in `onGet`; the `routeLoader$`'s `cacheControl: 'immutable'`
