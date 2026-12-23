# Router words

## Browser

- route: ✅ route; `/product/`; `/A/`; `/Home/`; renders; stays ❌ page; destination; target route;
  route A; Home; the home route; shows; appears; displays
  - route param: ✅ route param ❌ slug; path variable; URL param
  - search param: ✅ search param; `?sort=new` ❌ query param; query string
  - hash: ✅ hash; `#section` ❌ anchor
- HTML document: ✅ HTML document; opens; requests ❌ page; HTML page; boots
- MPA navigation: ✅ MPA navigation; opens; navigates ❌ hard navigation; loads the page from the
  server; navigation; reloads
- full page reload: ✅ full page reload; reloads ❌ reload; refresh; refreshes
- cross-origin: ✅ cross-origin; external site; external URL ❌ external app
- history
  - history entry: ✅ history entry; adds; replaces ❌ page in history; history item; pushes
  - the browser's Back button: ✅ the browser's Back button; presses ❌ Back; 'Back'; popstate;
    clicks; hits
  - the browser's Forward button: ✅ the browser's Forward button; presses ❌ Forward; 'Forward';
    popstate; clicks; hits
  - `popstate`: ✅ `popstate` ❌ Back; Forward
  - back/forward cache: ✅ back/forward cache; bfcache ❌ page cache
- scroll restoration: ✅ scroll restoration; restores ❌ scroll reset; scroll position; resets
- view transition: ✅ view transition; runs ❌ page transition; route animation; plays
- the beforeunload dialog: ✅ the beforeunload dialog; opens; accepts; dismisses ❌ confirm dialog;
  alert; pops up
- service worker: ✅ service worker; registers; unregisters ❌ SW; worker; boots
- status code: ✅ status code; answers with ❌ response status; error; error code; returns; gives
- headers: ✅ headers; sends; sets; removes ❌ `.headers`; attaches; drops
  - cookies
    - `Cookie`: ✅ `Cookie` ❌ request cookies; cookie header
    - `Set-Cookie`: ✅ `Set-Cookie` ❌ `.cookie`; cookie header
      - `HttpOnly`: ✅ `HttpOnly` ❌ server-only cookie; private cookie
      - `Secure`: ✅ `Secure` ❌ HTTPS-only cookie
      - `SameSite`: ✅ `SameSite` ❌ cross-site setting
      - `Max-Age`: ✅ `Max-Age` ❌ cookie lifetime; TTL
      - `Expires`: ✅ `Expires` ❌ expiry date
    - `Vary: Cookie`: ✅ `Vary: Cookie` ❌ per-user cache; cache by cookie
  - caching
    - `Cache-Control`: ✅ `Cache-Control` ❌ `.cacheControl()`; cache headers; caching
      - `public`: ✅ `public` ❌ CDN cache
      - `private`: ✅ `private` ❌ user cache
      - `no-store`: ✅ `no-store` ❌ no cache; uncached
      - `no-cache`: ✅ `no-cache` ❌ uncached; don't cache
      - `max-age`: ✅ `max-age` ❌ TTL; cache time
      - `s-maxage`: ✅ `s-maxage` ❌ CDN TTL
      - `stale-while-revalidate`: ✅ `stale-while-revalidate` ❌ SWR; background refresh
      - `immutable`: ✅ `immutable` ❌ forever cache; never changes
    - `Vary`: ✅ `Vary` ❌ cache key header
    - `ETag`: ✅ `ETag` ❌ version header
    - `If-None-Match`: ✅ `If-None-Match` ❌ ETag check
  - `Location`: ✅ `Location` ❌ `.redirect()`; redirect header
  - `Content-Type`: ✅ `Content-Type` ❌ MIME header; type header
  - `Content-Security-Policy`: ✅ `Content-Security-Policy`; CSP ❌ security header
- network
  - request: ✅ request; sends; answers; is in-flight; hangs; times out; is aborted ❌ call; fires;
    has not answered; waits for its request; under way; still loads; gets no answer; stuck; dropped
    - aborted request: ✅ aborted request ❌ failed request; cancelled request; dropped request; lost
      request
  - simulated 3G: ✅ simulated 3G ❌ 3G; throttled
  - simulated 4G: ✅ simulated 4G ❌ 4G; throttled
- CPU throttling
  - CPU throttling calibrated to low-tier mobile: ✅ CPU throttling calibrated to low-tier mobile ❌
    slow CPU; slow device; throttled
  - CPU throttling calibrated to mid-tier mobile: ✅ CPU throttling calibrated to mid-tier mobile ❌
    slow CPU; slow device; throttled
- pointer
  - hover: ✅ hover; hovering; hovers ❌ mouseover; pointerenter; mouses over
    - `mouseover`: ✅ `mouseover` ❌ hover; hovering
    - `pointerenter`: ✅ `pointerenter` ❌ hover; hovering
  - click: ✅ click; clicking; clicks ❌ pointerdown; mousedown; hits; taps; presses
    - `pointerdown`: ✅ `pointerdown` ❌ click; clicking
- accessibility
  - progressive enhancement: ✅ progressive enhancement ❌ graceful degradation; no-JS fallback
    - JavaScript disabled: ✅ JavaScript disabled ❌ no-JS mode; SSR-only mode
  - focus: ✅ focus; focusing; focuses; moves focus to ❌ tabbing to; selecting; selects
  - accessible name: ✅ accessible name ❌ label text; button text
  - role: ✅ role ❌ element type; tag
  - keyboard
    - `Tab`: ✅ `Tab`; pressing `Tab` ❌ tabbing; hitting tab
    - `Enter`: ✅ `Enter`; pressing `Enter` ❌ hitting enter; return key
    - `Space`: ✅ `Space`; pressing `Space` ❌ spacebar
    - `Escape`: ✅ `Escape`; pressing `Escape` ❌ Esc; hitting escape
    - `ArrowDown`: ✅ `ArrowDown`; pressing `ArrowDown` ❌ down arrow
    - `ArrowUp`: ✅ `ArrowUp`; pressing `ArrowUp` ❌ up arrow
    - `keydown`: ✅ `keydown`; `onKeyDown$` ❌ keypress; key event
- `<a>`: ✅ `<a>`; clicks ❌ anchor; link; follows

## Files

- `root.tsx`: ✅ `root.tsx` ❌ app component; App.tsx
- `entry.ssr`: ✅ `entry.ssr` ❌ server entry; bootstrap file
  - `createRenderer()`: ✅ `createRenderer()` ❌ render function; renderer factory
- `index.tsx`: ✅ `index.tsx` ❌ page file; route component; route module; route code; page chunk
- `index.mdx`: ✅ `index.mdx` ❌ markdown page
- `menu.md`: ✅ `menu.md` ❌ sidebar config; nav config
  - `useContent()`: ✅ `useContent()` ❌ content hook; MDX data
- layout: ✅ layout; `layout.tsx`; renders ❌ shell; wrapper; parent page; shows; wraps
  - named layout: ✅ named layout; `layout-narrow.tsx`; `index@narrow.tsx` ❌ layout variant;
    alternate layout
- `[param]` folder: ✅ `[param]` folder; dynamic route ❌ slug folder; wildcard
- `[...rest]` folder: ✅ `[...rest]` folder; catch-all route ❌ splat; wildcard
- `(group)` folder: ✅ `(group)` folder; route group ❌ hidden folder; pathless folder
- `404.tsx`: ✅ `404.tsx`; 404 route ❌ not-found page; error page
  - `useHttpStatus()`: ✅ `useHttpStatus()` ❌ status hook
- plugin: ✅ plugin; `plugin@auth.ts`; runs ❌ global middleware; server hook; fires; executes
- endpoint: ✅ endpoint; answers; runs ❌ API route; server route; responds; fires
- base path: ✅ base path; `basePathname` ❌ base URL; root path
  - `getBasePathname()`: ✅ `getBasePathname()` ❌ `import.meta.env.BASE_URL`; base URL getter
- trailing slash: ✅ trailing slash ❌ end slash; slash suffix
  - `getTrailingSlash()`: ✅ `getTrailingSlash()` ❌ slash setting; trailing slash flag

## SPA

- Qwik Router: ✅ Qwik Router ❌ Qwik City; qwik-city
  - `<QwikRouterProvider>`: ✅ `<QwikRouterProvider>` ❌ `<QwikCityProvider>`
    - `viewTransition`: ✅ `viewTransition` ❌ transition flag
  - `useQwikRouter()`: ✅ `useQwikRouter()` ❌ router setup; router init; Qwik Router hook
  - `<QwikRouterMockProvider>`: ✅ `<QwikRouterMockProvider>` ❌ `<QwikCityMockProvider>`; mock
    router; test provider
  - `<RouterOutlet>`: ✅ `<RouterOutlet>` ❌ outlet; router view
  - `<ServiceWorkerRegister>`: ✅ `<ServiceWorkerRegister>` ❌ SW register
  - `q:route`: ✅ `q:route`; `Q_ROUTE` ❌ route attribute
  - `QWIK_ROUTER_SCROLLER`: ✅ `QWIK_ROUTER_SCROLLER`; `_qRouterScroller` ❌ `QWIK_CITY_SCROLLER`;
    scroll container id
- SPA navigation: ✅ SPA navigation; the user navigates to; navigating to ❌ client-side navigation;
  soft navigation; navigation; an SPA navigation goes to; starts an SPA navigation
  - `<Link>`: ✅ `<Link>`; clicks; hovers ❌ link; Link; follows; taps
    - `<Link>` prefetch: ✅ `<Link>` prefetch; prefetches ❌ prefetch; preload; the `prefetch` prop;
      preloads; warms up
      - `prefetchData`: ✅ `prefetchData` ❌ data prefetch; loader prefetch
      - `prefetchBundles`: ✅ `prefetchBundles` ❌ JS prefetch; code prefetch
      - `intent`: ✅ `intent` ❌ on hover; hover prefetch
      - `visible`: ✅ `visible` ❌ in the viewport
      - `commit`: ✅ `commit` ❌ on click
      - `off`: ✅ `off` ❌ prefetch off; no prefetch
    - `replaceState`: ✅ `replaceState` ❌ replace navigation
    - `data-navigating`: ✅ `data-navigating` ❌ navigating class; pending link
  - `nav()`: ✅ `nav()`; `useNavigate()`; runs; resolves ❌ navigate(); goto; router.push; fires;
    settles
  - `q-route.json`: ✅ `q-route.json`; `q-route.json` request; sends; answers; redirects ❌ route
    check; server check; route resolution; asks; answers a redirect
- SPA refresh: ✅ SPA refresh; starts an SPA refresh ❌ reload; refresh; forced navigation; reloads;
  refreshes
- version skew: ✅ version skew ❌ deployment mismatch; outdated client
- `useLocation()`: ✅ `useLocation()` ❌ route state; location store
  - `.url`: ✅ `.url` ❌ `window.location`
  - `.prevUrl`: ✅ `.prevUrl` ❌ previous page; referrer
  - `.isNavigating`: ✅ `.isNavigating`; is true; is false ❌ pending navigation; in-flight
    navigation; settling; turns on; settles
- `usePreventNavigate$`: ✅ `usePreventNavigate$`; checks; allows; blocks; holds; throws ❌ guard;
  navigation guard; blocker; asks; is asked; prevents; lets through
  - allowed navigation: ✅ allowed navigation; is allowed ❌ approved navigation; confirmed
    navigation; passes
  - blocked navigation: ✅ blocked navigation; is blocked ❌ prevented navigation; cancelled
    navigation; refused navigation; rejected navigation
  - held navigation: ✅ held navigation; is held ❌ deferred navigation; paused navigation; pending
    navigation; waiting navigation
- document head: ✅ document head; `head` export; `useDocumentHead()`; updates ❌ meta tags; page
  head; patches
  - `<DocumentHeadTags>`: ✅ `<DocumentHeadTags>` ❌ head tags; meta tags

## Server / RPC

- middleware: ✅ middleware; runs; redirects; rewrites; throws ❌ hook; interceptor; guard; fires;
  executes
  - `onRequest`: ✅ `onRequest` ❌ request hook; before hook
  - `onGet`: ✅ `onGet` ❌ GET handler; get hook
  - `onPost`: ✅ `onPost` ❌ POST handler; post hook
  - `onPut`: ✅ `onPut` ❌ PUT handler
  - `onPatch`: ✅ `onPatch` ❌ PATCH handler
  - `onDelete`: ✅ `onDelete` ❌ DELETE handler
  - `onHead`: ✅ `onHead` ❌ HEAD handler
  - `onOptions`: ✅ `onOptions` ❌ OPTIONS handler; CORS handler
- `ev`: ✅ `ev`; `requestEvent` ❌ event; context; ctx
  - `getRequestEvent()`: ✅ `getRequestEvent()` ❌ AsyncLocalStorage; current request
  - `.redirect()`: ✅ `.redirect()`; redirects ❌ navigate; forward; `Location`; sends to
    - `RedirectMessage`: ✅ `RedirectMessage` ❌ redirect error; redirect exception
  - `.error()`: ✅ `.error()`; throws ❌ fails; errors out; rejects; raises
    - `ServerError`: ✅ `ServerError` ❌ server exception; error response
    - `getErrorHtml()`: ✅ `getErrorHtml()` ❌ error template; error page
  - `.rewrite()`: ✅ `.rewrite()`; rewrites ❌ internal redirect; proxy; alias; maps to
    - rewrite target: ✅ rewrite target ❌ rewritten route
    - `RewriteMessage`: ✅ `RewriteMessage` ❌ rewrite error; rewrite exception
  - `.status()`: ✅ `.status()` ❌ response code; HTTP code
  - `.cacheControl()`: ✅ `.cacheControl()` ❌ cache headers; caching; `Cache-Control`
  - `.next()`: ✅ `.next()` ❌ continue; pass through
  - `.exit()`: ✅ `.exit()`; exits ❌ stop; return early; bail out; aborts
    - `AbortMessage`: ✅ `AbortMessage` ❌ exit exception; stop signal
  - `.exited`: ✅ `.exited` ❌ finished; done
  - `.headers`: ✅ `.headers` ❌ request headers; headers
  - `.cookie`: ✅ `.cookie` ❌ document.cookie; `Set-Cookie`
    - `mergeHeadersCookies()`: ✅ `mergeHeadersCookies()` ❌ cookie merge; append cookies
  - `.json()`: ✅ `.json()` ❌ `Response.json()`; json helper
  - `.text()`: ✅ `.text()` ❌ `new Response()`
  - `.html()`: ✅ `.html()` ❌ `new Response()`
  - `.send()`: ✅ `.send()` ❌ res.send; respond
  - `.getWritableStream()`: ✅ `.getWritableStream()` ❌ response stream; res.write
  - `.headersSent`: ✅ `.headersSent` ❌ response sent; committed
  - `.url`: ✅ `.url` ❌ `request.url`
  - `.originalUrl`: ✅ `.originalUrl` ❌ pre-rewrite URL
  - `.pathname`: ✅ `.pathname` ❌ path
  - `.basePathname`: ✅ `.basePathname` ❌ base URL
  - `.params`: ✅ `.params` ❌ path params; slugs
  - `.query`: ✅ `.query` ❌ `url.searchParams`; query string
  - `.method`: ✅ `.method` ❌ verb; HTTP verb
  - `.request`: ✅ `.request` ❌ req
  - `.parseBody()`: ✅ `.parseBody()` ❌ `request.json()`; `request.formData()`
  - `.locale()`: ✅ `.locale()` ❌ language; lang
  - `.platform`: ✅ `.platform` ❌ runtime context
  - `.env`: ✅ `.env` ❌ process.env
  - `.sharedMap`: ✅ `.sharedMap` ❌ locals; context
  - `.clientConn`: ✅ `.clientConn` ❌ client IP; remote address
  - `.signal`: ✅ `.signal` ❌ abort controller
- `routeLoader$`: ✅ `routeLoader$`; route loader; loader; runs; answers; redirects; throws ❌ data
  loader; loads; fires; answers a redirect; answers with a redirect
  - blocking `routeLoader$`: ✅ blocking `routeLoader$`; blocking loader ❌ loader
  - streamed `routeLoader$`: ✅ streamed `routeLoader$` (`blockSSR: false`); streamed loader ❌
    loader; background loader; non-blocking loader
    - late redirect: ✅ late redirect; redirects after its route renders ❌ streamed redirect; delayed
      redirect; redirect after commit
  - immutable `routeLoader$`: ✅ immutable `routeLoader$`; immutable loader ❌ static loader; cached
    loader
  - layout `routeLoader$`: ✅ layout `routeLoader$`; layout loader ❌ parent loader; parent page's
    loader; parent `routeLoader$`; shared loader
  - refetch: ✅ refetch; refetches ❌ reload; revalidate; reloads; revalidates; refreshes
  - `.value`: ✅ `.value` ❌ loader data; result
  - `search`: ✅ `search` ❌ search-filtered; query dependencies
  - `serializationStrategy`: ✅ `serializationStrategy` ❌ serialize option
  - loader cache: ✅ loader cache; `clearLoaderCache()`; clears ❌ data cache; loader memo; purges;
    flushes
  - the `q-loader` request: ✅ the `q-loader` request; loader request; sends; answers ❌ data request;
    q-data; request; asks; fires
- `routeAction$`: ✅ `routeAction$`; route action; action; runs; answers ❌ server action; posts;
  dispatches; fires; executes
  - `globalAction$`: ✅ `globalAction$`; global action ❌ shared action; app action
  - `invalidate`: ✅ `invalidate`; invalidates ❌ revalidate; reload list; refreshes
  - `<Form>`: ✅ `<Form>`; submits ❌ Form; form; sends; posts
    - SPA submission: ✅ SPA submission ❌ ajax submit; client submit
    - native submission: ✅ native submission; `<Form reloadDocument>` ❌ form post; regular submit
    - `onSubmitCompleted$`: ✅ `onSubmitCompleted$` ❌ onSuccess; after submit
    - `spaReset`: ✅ `spaReset` ❌ form reset
  - `.submit()`: ✅ `.submit()` ❌ dispatch; trigger
  - `.isRunning`: ✅ `.isRunning` ❌ pending; loading; submitting
  - `.value`: ✅ `.value` ❌ result; response
  - `fail()`: ✅ `fail()`; fails ❌ validation error; error; errors
- validation
  - `zod$`: ✅ `zod$` ❌ zod; Zod schema
  - `valibot$`: ✅ `valibot$` ❌ valibot; Valibot schema
  - `validator$`: ✅ `validator$` ❌ custom validator; validate function
- `server$`: ✅ `server$` function; server function; calls; answers ❌ RPC; server action; invokes;
  fires
- SSR cache: ✅ SSR cache; `clearSsrCache()`; clears ❌ page cache; HTML cache; purges; flushes

## Build

- `qwikRouter()`: ✅ `qwikRouter()` ❌ `qwikCity()`
  - `strictLoaders`: ✅ `strictLoaders` ❌ strict mode
  - `getRouterConfig()`: ✅ `getRouterConfig()`; `QwikRouterConfig` ❌ `qwikCityPlan`; route manifest
    - `getRoutes()`: ✅ `getRoutes()` ❌ route list; route table
- adapters
  - adapter: ✅ adapter ❌ deployment target; server preset
    - `viteAdapter()`: ✅ `viteAdapter()` ❌ base adapter
    - `extendConfig()`: ✅ `extendConfig()` ❌ `mergeConfig()`; config merge
    - `nodeServerAdapter()`: ✅ `nodeServerAdapter()`; Node adapter ❌ Express adapter; Node preset
    - `bunServerAdapter()`: ✅ `bunServerAdapter()`; Bun adapter ❌ Bun preset
    - `denoServerAdapter()`: ✅ `denoServerAdapter()`; Deno adapter ❌ Deno preset
    - `cloudflarePagesAdapter()`: ✅ `cloudflarePagesAdapter()`; Cloudflare Pages adapter ❌
      Cloudflare Workers adapter
    - `netlifyEdgeAdapter()`: ✅ `netlifyEdgeAdapter()`; Netlify Edge adapter ❌ Netlify Functions
      adapter
    - `vercelEdgeAdapter()`: ✅ `vercelEdgeAdapter()`; Vercel Edge adapter ❌ Vercel serverless
      adapter
    - `azureSwaAdapter()`: ✅ `azureSwaAdapter()`; Azure Static Web Apps adapter ❌ Azure Functions
      adapter
    - `cloudRunAdapter()`: ✅ `cloudRunAdapter()`; Cloud Run adapter ❌ GCP adapter
    - `ssgAdapter()`: ✅ `ssgAdapter()`; `staticAdapter()` ❌ export adapter
  - `createQwikRouter()`: ✅ `createQwikRouter()` ❌ `createQwikCity()`; server middleware factory
    - `requestHandler()`: ✅ `requestHandler()` ❌ request listener; fetch handler
- SSG: ✅ SSG; static generation; `onStaticGenerate`; generates; writes ❌ prerender; static export;
  prerenders; exports
  - `runSsg()`: ✅ `runSsg()` ❌ SSG script; prerender run
  - `generate()`: ✅ `generate()` ❌ `generateStatic()`; SSG build
  - `startWorker()`: ✅ `startWorker()`; SSG worker ❌ render worker; worker thread
