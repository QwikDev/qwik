# Router words

## Routes

- route: ✅ route; /product/ ❌ page; destination; target route

## Browser

- MPA navigation: ✅ MPA navigation ❌ hard navigation; loads the page from the server; navigation
- full page reload: ✅ full page reload ❌ reload; refresh
- history
  - the browser's Back button: ✅ the browser's Back button ❌ Back; "Back"; popstate
  - the browser's Forward button: ✅ the browser's Forward button ❌ Forward; "Forward"; popstate
- `<a>`: ✅ `<a>` ❌ anchor; link
- hovering: ✅ hovering ❌ mouseover; pointerenter

## SPA

- SPA navigation: ✅ SPA navigation ❌ client-side navigation; soft navigation; navigation
  - `<Link>`: ✅ `<Link>` ❌ link; Link
    - `<Link>` prefetch: ✅ `<Link>` prefetch; `prefetchData`; `prefetchBundles` ❌ prefetch; preload;
      the `prefetch` prop
      - `intent`: ✅ `intent` ❌ on hover; hover prefetch
      - `visible`: ✅ `visible` ❌ in the viewport
      - `commit`: ✅ `commit` ❌ on click
      - `off`: ✅ `off` ❌ prefetch off; no prefetch
  - `nav()`: ✅ `nav()` ❌ navigate(); goto; router.push
  - `q-route.json`: ✅ `q-route.json` ❌ route check; server check; route resolution; request
- SPA refresh: ✅ SPA refresh ❌ reload; refresh; forced navigation
- `useLocation()`: ✅ `useLocation()` ❌ route state; location store
  - `isNavigating`: ✅ `isNavigating` ❌ pending navigation; in-flight navigation; settling
- `usePreventNavigate$`: ✅ `usePreventNavigate$` ❌ guard; navigation guard; blocker

## Server

- middleware: ✅ middleware ❌ hook; interceptor; guard
- `ev`: ✅ `ev`; `requestEvent` ❌ event; context; ctx
  - `.redirect()`: ✅ `.redirect()` ❌ navigate; forward
  - `.error()`: ✅ `.error()` ❌ fails; errors out; rejects
  - `.rewrite()`: ✅ `.rewrite()` ❌ internal redirect; proxy; alias
  - `.status()`: ✅ `.status()` ❌ response code; HTTP code
  - `.cacheControl()`: ✅ `.cacheControl()` ❌ cache headers; caching
  - `.next()`: ✅ `.next()` ❌ continue; pass through
  - `.exit()`: ✅ `.exit()` ❌ abort; stop; return early
- `routeLoader$`: ✅ `routeLoader$`; route loader; loader ❌ data loader
  - blocking `routeLoader$`: ✅ blocking `routeLoader$`; blocking loader ❌ loader
  - streamed `routeLoader$`: ✅ streamed `routeLoader$` (`blockSSR: false`); streamed loader ❌ loader;
    background loader; non-blocking loader
  - `q-loader` request: ✅ the `q-loader` request; loader request ❌ data request; q-data; request
- `routeAction$`: ✅ `routeAction$`; route action; action ❌ server action; posts; dispatches
  - `<Form>`: ✅ `<Form>` ❌ Form; form
- `server$`: ✅ `server$` function; server function ❌ RPC; endpoint; server action
- HTML streaming: ✅ HTML streaming ❌ streamed HTML; streaming
  - OOOS: ✅ OOOS; out-of-order streaming ❌ out of order streaming; out-of-order rendering; streaming
  - in-order streaming: ✅ in-order streaming ❌ streaming
