# Router words

### route

✅ route; /product/
❌ page; destination; target route

### SPA navigation

✅ SPA navigation
❌ client-side navigation; soft navigation; navigation

### MPA navigation

✅ MPA navigation
❌ hard navigation; loads the page from the server; navigation

### full page reload

✅ full page reload
❌ reload; refresh

### SPA refresh

✅ SPA refresh
❌ reload; refresh; forced navigation

### the browser's Back button

✅ the browser's Back button; the browser's Forward button
❌ Back; "Back"; popstate

### `<Link>`

✅ `<Link>`; a plain `<a>`
❌ link; Link; anchor

### hovering a `<Link>`

✅ hovering a `<Link>`
❌ prefetch; intent

### `nav()`

✅ `nav()`
❌ navigate(); goto; router.push

### `useLocation()`

✅ `useLocation()`; `isNavigating`
❌ route state; location store; pending navigation; in-flight navigation; settling

### `usePreventNavigate$`

✅ `usePreventNavigate$`
❌ guard; navigation guard; blocker

### `q-route.json`

✅ `q-route.json`
❌ route check; server check; route resolution; request

### `routeLoader$`

✅ `routeLoader$`; blocking `routeLoader$`; streamed `routeLoader$` (`blockSSR: false`)
❌ loader; data loader; background loader; non-blocking loader

### `q-loader` request

✅ the `q-loader` request
❌ loader request; data request; q-data; request

### `routeAction$`

✅ `routeAction$`; `<Form>`
❌ server action; action; posts; dispatches; Form

### `server$`

✅ `server$` function
❌ RPC; endpoint; server action

### middleware

✅ middleware; `onRequest`; `onGet`
❌ hook; interceptor; guard
