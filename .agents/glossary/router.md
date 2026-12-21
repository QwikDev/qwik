# Router words

- route: ✅ route; /product/ ❌ page; destination; target route
- SPA navigation: ✅ SPA navigation ❌ client-side navigation; soft navigation; navigation
- SPA refresh: ✅ SPA refresh ❌ reload; refresh; forced navigation
- `<Link>`: ✅ `<Link>` ❌ link; Link
  - `<Link>` prefetch: ✅ `prefetchData`; `prefetchBundles` ❌ prefetch; preload; the `prefetch` prop
    - `intent`: ✅ `intent` ❌ on hover; hover prefetch
    - `visible`: ✅ `visible` ❌ in the viewport
    - `commit`: ✅ `commit` ❌ on click
    - `off`: ✅ `off` ❌ prefetch off; no prefetch
- `nav()`: ✅ `nav()` ❌ navigate(); goto; router.push
- `useLocation()`: ✅ `useLocation()` ❌ route state; location store
  - `isNavigating`: ✅ `isNavigating` ❌ pending navigation; in-flight navigation; settling
- `usePreventNavigate$`: ✅ `usePreventNavigate$` ❌ guard; navigation guard; blocker
- `q-route.json`: ✅ `q-route.json` ❌ route check; server check; route resolution; request
- `routeLoader$`: ✅ `routeLoader$` ❌ loader; data loader
  - blocking `routeLoader$`: ✅ blocking `routeLoader$` ❌ blocking loader
  - streamed `routeLoader$`: ✅ streamed `routeLoader$` (`blockSSR: false`) ❌ streamed loader;
    background loader; non-blocking loader
  - `q-loader` request: ✅ the `q-loader` request ❌ loader request; data request; q-data; request
- `routeAction$`: ✅ `routeAction$` ❌ server action; action; posts; dispatches
  - `<Form>`: ✅ `<Form>` ❌ Form; form
- `server$`: ✅ `server$` function ❌ RPC; endpoint; server action
- middleware: ✅ middleware ❌ hook; interceptor; guard
