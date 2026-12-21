# Router words

## Browser

- route: ✅ route; /product/ ❌ page; destination; target route
  - route param: ✅ route param ❌ slug; path variable; URL param
  - search param: ✅ search param; `?sort=new` ❌ query param; query string
  - hash: ✅ hash; `#section` ❌ anchor
- HTML document: ✅ HTML document ❌ page; HTML page
- MPA navigation: ✅ MPA navigation ❌ hard navigation; loads the page from the server; navigation
- full page reload: ✅ full page reload ❌ reload; refresh
- history
  - history entry: ✅ history entry ❌ page in history; history item
  - the browser's Back button: ✅ the browser's Back button ❌ Back; "Back"; popstate
  - the browser's Forward button: ✅ the browser's Forward button ❌ Forward; "Forward"; popstate
  - `popstate`: ✅ `popstate` ❌ Back; Forward
- scroll restoration: ✅ scroll restoration ❌ scroll reset; scroll position
- view transition: ✅ view transition ❌ page transition; route animation
- the beforeunload dialog: ✅ the beforeunload dialog ❌ confirm dialog; alert
- headers: ✅ headers ❌ `.headers`
  - `Cache-Control`: ✅ `Cache-Control` ❌ `.cacheControl()`; cache headers; caching
  - `Set-Cookie`: ✅ `Set-Cookie` ❌ `.cookie`; cookie header
  - `Location`: ✅ `Location` ❌ `.redirect()`; redirect header
- response status: ✅ response status ❌ error; error code
- offline: ✅ offline ❌ network down; disconnected
- `<a>`: ✅ `<a>` ❌ anchor; link
- hovering: ✅ hovering; hover ❌ mouseover; pointerenter
  - `mouseover`: ✅ `mouseover` ❌ hover; hovering
  - `pointerenter`: ✅ `pointerenter` ❌ hover; hovering
- clicking: ✅ clicking; click ❌ pointerdown; mousedown
  - `pointerdown`: ✅ `pointerdown` ❌ click; clicking

## Files

- `index.tsx`: ✅ `index.tsx` ❌ page file; route component
- layout: ✅ layout; `layout.tsx` ❌ shell; wrapper; parent page
  - named layout: ✅ named layout; `layout-narrow.tsx`; `index@narrow.tsx` ❌ layout variant;
    alternate layout
- `[param]` folder: ✅ `[param]` folder; dynamic route ❌ slug folder; wildcard
- `[...rest]` folder: ✅ `[...rest]` folder; catch-all route ❌ splat; wildcard
- `(group)` folder: ✅ `(group)` folder; route group ❌ hidden folder; pathless folder
- `404.tsx`: ✅ `404.tsx`; 404 route ❌ not-found page; error page
- plugin: ✅ plugin; `plugin@auth.ts` ❌ global middleware; server hook
- endpoint: ✅ endpoint ❌ API route; server route
- route module: ✅ route module ❌ route code; page chunk

## SPA

- Qwik Router: ✅ Qwik Router ❌ Qwik City; qwik-city
  - `<QwikRouterProvider>`: ✅ `<QwikRouterProvider>` ❌ `<QwikCityProvider>`
  - `<RouterOutlet>`: ✅ `<RouterOutlet>` ❌ outlet; router view
- SPA navigation: ✅ SPA navigation ❌ client-side navigation; soft navigation; navigation
  - `<Link>`: ✅ `<Link>` ❌ link; Link
    - `<Link>` prefetch: ✅ `<Link>` prefetch ❌ prefetch; preload; the `prefetch` prop
      - `prefetchData`: ✅ `prefetchData` ❌ data prefetch; loader prefetch
      - `prefetchBundles`: ✅ `prefetchBundles` ❌ JS prefetch; code prefetch
      - `intent`: ✅ `intent` ❌ on hover; hover prefetch
      - `visible`: ✅ `visible` ❌ in the viewport
      - `commit`: ✅ `commit` ❌ on click
      - `off`: ✅ `off` ❌ prefetch off; no prefetch
    - `replaceState`: ✅ `replaceState` ❌ replace navigation
  - `nav()`: ✅ `nav()`; `useNavigate()` ❌ navigate(); goto; router.push
  - `q-route.json`: ✅ `q-route.json` ❌ route check; server check; route resolution; request
- SPA refresh: ✅ SPA refresh ❌ reload; refresh; forced navigation
- `useLocation()`: ✅ `useLocation()` ❌ route state; location store
  - `isNavigating`: ✅ `isNavigating` ❌ pending navigation; in-flight navigation; settling
- `usePreventNavigate$`: ✅ `usePreventNavigate$` ❌ guard; navigation guard; blocker
- document head: ✅ document head; `head` export; `useDocumentHead()` ❌ meta tags; page head

## Server / RPC

- adapter: ✅ adapter ❌ deployment target; server preset
- middleware: ✅ middleware ❌ hook; interceptor; guard
  - `onRequest`: ✅ `onRequest` ❌ request hook; before hook
- `ev`: ✅ `ev`; `requestEvent` ❌ event; context; ctx
  - `getRequestEvent()`: ✅ `getRequestEvent()` ❌ AsyncLocalStorage; current request
  - `.redirect()`: ✅ `.redirect()` ❌ navigate; forward; `Location`
  - `.error()`: ✅ `.error()` ❌ fails; errors out; rejects
  - `.rewrite()`: ✅ `.rewrite()` ❌ internal redirect; proxy; alias
  - `.status()`: ✅ `.status()` ❌ response code; HTTP code
  - `.cacheControl()`: ✅ `.cacheControl()` ❌ cache headers; caching; `Cache-Control`
  - `.next()`: ✅ `.next()` ❌ continue; pass through
  - `.exit()`: ✅ `.exit()` ❌ abort; stop; return early
  - `.headers`: ✅ `.headers` ❌ request headers; headers
  - `.cookie`: ✅ `.cookie` ❌ document.cookie; `Set-Cookie`
  - `.json()`: ✅ `.json()` ❌ `Response.json()`; json helper
  - `.text()`: ✅ `.text()` ❌ `new Response()`
  - `.html()`: ✅ `.html()` ❌ `new Response()`
  - `.send()`: ✅ `.send()` ❌ res.send; respond
  - `.getWritableStream()`: ✅ `.getWritableStream()` ❌ response stream; res.write
  - `.headersSent`: ✅ `.headersSent` ❌ response sent; committed
  - `.url`: ✅ `.url` ❌ `request.url`
  - `.pathname`: ✅ `.pathname` ❌ path
  - `.params`: ✅ `.params` ❌ path params; slugs
  - `.query`: ✅ `.query` ❌ `url.searchParams`; query string
  - `.method`: ✅ `.method` ❌ verb; HTTP verb
  - `.request`: ✅ `.request` ❌ req
  - `.parseBody()`: ✅ `.parseBody()` ❌ `request.json()`; `request.formData()`
  - `.locale()`: ✅ `.locale()` ❌ language; lang
  - `.platform`: ✅ `.platform` ❌ runtime context
  - `.env`: ✅ `.env` ❌ process.env
  - `.sharedMap`: ✅ `.sharedMap` ❌ locals; context; store
  - `.clientConn`: ✅ `.clientConn` ❌ client IP; remote address
  - `.signal`: ✅ `.signal` ❌ abort controller
- `routeLoader$`: ✅ `routeLoader$`; route loader; loader ❌ data loader
  - blocking `routeLoader$`: ✅ blocking `routeLoader$`; blocking loader ❌ loader
  - streamed `routeLoader$`: ✅ streamed `routeLoader$` (`blockSSR: false`); streamed loader ❌ loader;
    background loader; non-blocking loader
  - immutable `routeLoader$`: ✅ immutable `routeLoader$`; immutable loader ❌ static loader; cached
    loader
  - `search` option: ✅ `search` ❌ search-filtered; query dependencies
  - `q-loader` request: ✅ the `q-loader` request; loader request ❌ data request; q-data; request
- `routeAction$`: ✅ `routeAction$`; route action; action ❌ server action; posts; dispatches
  - `globalAction$`: ✅ `globalAction$`; global action ❌ shared action; app action
  - `<Form>`: ✅ `<Form>` ❌ Form; form
    - SPA submission: ✅ SPA submission ❌ ajax submit; client submit
    - native submission: ✅ native submission; `<Form reloadDocument>` ❌ form post; regular submit
  - `action.submit()`: ✅ `action.submit()` ❌ dispatch; trigger
  - `isRunning`: ✅ `isRunning` ❌ pending; loading; submitting
  - `action.value`: ✅ `action.value` ❌ result; response
  - `fail()`: ✅ `fail()` ❌ validation error; error
- validation
  - `zod$`: ✅ `zod$` ❌ zod; Zod schema
  - `valibot$`: ✅ `valibot$` ❌ valibot; Valibot schema
  - `validator$`: ✅ `validator$` ❌ custom validator; validate function
- `server$`: ✅ `server$` function; server function ❌ RPC; server action
- HTML streaming: ✅ HTML streaming ❌ streamed HTML; streaming
  - OOOS: ✅ OOOS; out-of-order streaming ❌ out of order streaming; out-of-order rendering; streaming
  - in-order streaming: ✅ in-order streaming ❌ streaming
- SSG: ✅ SSG; static generation; `onStaticGenerate` ❌ prerender; static export
