# @qwik.dev/core

## 2.0.0-rc.7

### Minor Changes

- ✨ `getRequestEvent()` and `getLocale()` now keep the current request on Deno runtimes without Node compatibility (by [@NaitLee](https://github.com/NaitLee) in [#9735](https://github.com/QwikDev/qwik/pull/9735))

- ✨ the experimental `blockSSR` loader option is now `blocking`, and its feature flag is `streamedLoaders`. with the flag on, loaders stream by default and `blocking: true` makes one block. (by [@maiieul](https://github.com/maiieul) in [#9741](https://github.com/QwikDev/qwik/pull/9741))

  to upgrade from `blockSSR`: replace `experimental: ['blockSSR']` with `['streamedLoaders']` and `blockSSR: true` with `blocking: true`, remove `blockSSR: false`, and add `blocking: true` to every other loader that guards the route, redirects, rewrites, sets a status, or writes headers or cookies.

### Patch Changes

- 🐞🩹 a task that is still running or due to run when its component goes away no longer stays subscribed, and its `cleanup()` is called. (by [@maiieul](https://github.com/maiieul) in [#9835](https://github.com/QwikDev/qwik/pull/9835))

- 🐞🩹 the dev-mode Click-to-Source notice is hidden from screen readers again (by [@rapporian](https://github.com/rapporian) in [#9773](https://github.com/QwikDev/qwik/pull/9773))

- 🐞🩹 `getLocale()` returns the request locale during SSR, including in computed, serializer and track functions. (by [@KaustubhRai-89](https://github.com/KaustubhRai-89) in [#9896](https://github.com/QwikDev/qwik/pull/9896))

- 🐞🩹 a component prop named `value` updates without rerendering the component, like any other prop (by [@sagarrsharmaa](https://github.com/sagarrsharmaa) in [#9711](https://github.com/QwikDev/qwik/pull/9711))

- 🐞🩹 prevent pending async handlers from delaying clicks and link navigation on other elements (by [@Varixo](https://github.com/Varixo) in [#9754](https://github.com/QwikDev/qwik/pull/9754))

- 🐞🩹 a component that waits for a value still renders it when its parent changes one of its props during the wait. (by [@maiieul](https://github.com/maiieul) in [#9835](https://github.com/QwikDev/qwik/pull/9835))

- 🐞🩹 migrate-v2 no longer makes an app with CommonJS `.js` files an ES module, which broke scripts such as a `postinstall` (by [@maiieul](https://github.com/maiieul) in [#9703](https://github.com/QwikDev/qwik/pull/9703))

- 🐞🩹 migrate-v2 lists the changes that need attention even when installing the dependencies fails (by [@maiieul](https://github.com/maiieul) in [#9703](https://github.com/QwikDev/qwik/pull/9703))

- 🐞🩹 migrate-v2 keeps `@builder.io/qwik` in the overrides and other package manager settings, instead of turning them into overrides of `@qwik.dev/core` (by [@maiieul](https://github.com/maiieul) in [#9703](https://github.com/QwikDev/qwik/pull/9703))

- 🐞🩹 migrate-v2 keeps Qwik dependencies installed from a URL, `workspace:` or `file:` (by [@maiieul](https://github.com/maiieul) in [#9703](https://github.com/QwikDev/qwik/pull/9703))

- 🐞🩹 migrate-v2 writes the pnpm overrides to `pnpm-workspace.yaml` from pnpm 10.6, as pnpm 11 and later no longer read them from `package.json` (by [@maiieul](https://github.com/maiieul) in [#9703](https://github.com/QwikDev/qwik/pull/9703))

- 🐞🩹 migrate-v2 uses the project's package manager, even when run with `npx` (by [@maiieul](https://github.com/maiieul) in [#9703](https://github.com/QwikDev/qwik/pull/9703))

- 🐞🩹 Name Qwik's dynamic code-splitting groups in Rolldown timing reports. (by [@aslanmuradov](https://github.com/aslanmuradov) in [#9700](https://github.com/QwikDev/qwik/pull/9700))

- 🐞🩹 with the TypeScript optimizer, a component that imports `_capturesObj` no longer fails to build when one of its QRLs captures a variable (by [@maiieul](https://github.com/maiieul) in [#9863](https://github.com/QwikDev/qwik/pull/9863))

- 🐞🩹 `<Pending>` and `<Catch>` content that is ready just before the page state is written no longer breaks the page (by [@maiieul](https://github.com/maiieul) in [`560d2d4`](https://github.com/QwikDev/qwik/commit/560d2d4a388ac80b93abe47070765a0a3feabe31))

- 🐞🩹 Preserve Vite's default module resolution conditions in production client builds so dependencies with a `browser` export resolve to the browser entry. (by [@aslanmuradov](https://github.com/aslanmuradov) in [#9692](https://github.com/QwikDev/qwik/pull/9692))

- 🐞🩹 an element rendering again no longer rewrites its document and window event attributes or fires qinit and qidle again (by [@JuicyBenjamin](https://github.com/JuicyBenjamin) in [#9737](https://github.com/QwikDev/qwik/pull/9737))

- 🐞🩹 reject malformed function references, and never run functions or computations restored from request data (by [@Varixo](https://github.com/Varixo) in [`e35dd0e`](https://github.com/QwikDev/qwik/commit/e35dd0e8a107deabf7c244031c2f2a62269d0688))

- 🐞🩹 with the TypeScript optimizer, a page using code from a minified library, such as `<Pending>` in a production build, could throw `ReferenceError: returntrue is not defined` (by [@Varixo](https://github.com/Varixo) in [#9725](https://github.com/QwikDev/qwik/pull/9725))

- 🐞🩹 a small request with crafted serialized data could make the server run out of memory. (by [@Varixo](https://github.com/Varixo) in [`56ba681`](https://github.com/QwikDev/qwik/commit/56ba68115d5ce9efa970de2cfee9ac89cee1e9b3))

- 🐞🩹 signal text and attributes no longer show the value of a signal they stopped reading, and text no longer adds a subscription on every rerender (by [@Varixo](https://github.com/Varixo) in [#9803](https://github.com/QwikDev/qwik/pull/9803))

- 🐞🩹 a Qwik component wrapped with `reactify$()` renders when an element follows its React component. (by [@maiieul](https://github.com/maiieul) in [#9835](https://github.com/QwikDev/qwik/pull/9835))

- 🐞🩹 release the subscriptions of components, JSX expressions and attributes that waited for a value. (by [@maiieul](https://github.com/maiieul) in [#9835](https://github.com/QwikDev/qwik/pull/9835))

- 🐞🩹 prevent request-derived worker arguments from importing modules outside the server build directory. (by [@Varixo](https://github.com/Varixo) in [`e95a797`](https://github.com/QwikDev/qwik/commit/e95a797d69ae4d4213d65faa5f217ba27859addb))

- 🐞🩹 numeric `fillOpacity`, `floodOpacity`, `stopOpacity`, `strokeOpacity` and `strokeMiterlimit` styles no longer get a `px` unit, which made browsers drop them (by [@iskhakovzak](https://github.com/iskhakovzak) in [#9851](https://github.com/QwikDev/qwik/pull/9851))

- 🐞🩹 a task whose async `cleanup()` still runs when its component goes away no longer runs again. (by [@maiieul](https://github.com/maiieul) in [#9835](https://github.com/QwikDev/qwik/pull/9835))

- 🐞🩹 testing `userEvent` gives events their `target`, and accepts one in the payload (by [@maiieul](https://github.com/maiieul) in [#9717](https://github.com/QwikDev/qwik/pull/9717))

- 🐞🩹 testing `trigger` no longer waits for other events' pending handlers (by [@maiieul](https://github.com/maiieul) in [#9316](https://github.com/QwikDev/qwik/pull/9316))

- 🐞🩹 skip client manifests and their warnings in library builds (by [@azizu06](https://github.com/azizu06) in [#9729](https://github.com/QwikDev/qwik/pull/9729))

- 🐞🩹 keep `ssrRenderToDom` and hmr working in dev tests (by [@sanketpatel32](https://github.com/sanketpatel32) in [#9659](https://github.com/QwikDev/qwik/pull/9659))

- Updated dependencies [[`68127b8`](https://github.com/QwikDev/qwik/commit/68127b8a22c5f54d4a4c5c11412aae0964b1ba5f)]:
  - @qwik.dev/optimizer@2.0.0-rc.7

## 2.0.0-rc.6

### Major Changes

- ✨ remove `QwikManifest.core`, so pages without event handlers or visible tasks no longer preload core (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- ✨ remove the `component` and `hook` entry strategies; use `smart` and `segment` instead (by [@maiieul](https://github.com/maiieul) in [#9480](https://github.com/QwikDev/qwik/pull/9480))

### Minor Changes

- feat!: default loader serialization to auto, including unrendered fields in html; set defaultLoadersSerializationStrategy to never for previous behavior (by [@Varixo](https://github.com/Varixo) in [#9430](https://github.com/QwikDev/qwik/pull/9430))

- ✨ experimental `binaryState` flag serializes container state as a byte stream (by [@wmertens](https://github.com/wmertens) in [#9493](https://github.com/QwikDev/qwik/pull/9493))

- ✨ core and the router start loading with the page's head, without waiting for its stylesheets, and core's handlers load with core. A Vite plugin can link its own chunks the same way with `registerEagerModules`. (by [@maiieul](https://github.com/maiieul) in [#9658](https://github.com/QwikDev/qwik/pull/9658))

- ✨ remove the `statePrewarm` render option; state is always restored lazily (by [@maiieul](https://github.com/maiieul) in [#9580](https://github.com/QwikDev/qwik/pull/9580))

### Patch Changes

- 🐞🩹 vite plugin failing to load vite in strict package layouts (in [`062a66c`](https://github.com/QwikDev/qwik/commit/062a66c1931f9af30dcbeb435882c95572b17641))

- 🐞🩹 every dynamic import was treated as slow to download when ranking preloads (by [@wmertens](https://github.com/wmertens) in [#9495](https://github.com/QwikDev/qwik/pull/9495))

- 🐞🩹 bundle totals counted shared imports once per import path (by [@wmertens](https://github.com/wmertens) in [#9495](https://github.com/QwikDev/qwik/pull/9495))

- 🐞🩹 a computed read through context or props stops working when the reading component unmounts (by [@Varixo](https://github.com/Varixo) in [#9624](https://github.com/QwikDev/qwik/pull/9624))

- 🐞🩹 keep the dev server running when SSR can't serialize a function (by [@mmporong](https://github.com/mmporong) in [#9538](https://github.com/QwikDev/qwik/pull/9538))

- 🐞🩹 vitest no longer reuses modules transformed with other experimental flags (by [@wmertens](https://github.com/wmertens) in [#9493](https://github.com/QwikDev/qwik/pull/9493))

- 🐞🩹 async computeds read inside a streamed `<Pending>` no longer get aborted during SSR (by [@wmertens](https://github.com/wmertens) in [#9499](https://github.com/QwikDev/qwik/pull/9499))

- perf: `<Show>`, `<Each>`, `<Pending>`, `<Reveal>` and `<Catch>` load only on pages that render them (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- refactor: core's own event and task handlers load as regular library segments (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- refactor: core's own QRLs compile like any Qwik library's (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- 🐞🩹 dev mode shows errors in Vite's overlay, instead of a wrapper that could freeze the page or lose elements (by [@maiieul](https://github.com/maiieul) in [#9628](https://github.com/QwikDev/qwik/pull/9628))

- 🐞🩹 keep the dev server running after any qwik error during SSR, such as a missing context provider (by [@rapporian](https://github.com/rapporian) in [#9675](https://github.com/QwikDev/qwik/pull/9675))

- 🐞🩹 keep devtools compatible with current framework apis and dependencies. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#9507](https://github.com/QwikDev/qwik/pull/9507))

- 🐞🩹 highest priority preloads go out before speculative ones after an early click (by [@maiieul](https://github.com/maiieul) in [#9479](https://github.com/QwikDev/qwik/pull/9479))

- 🐞🩹 a click before the page's load event is preloaded like one after it (by [@maiieul](https://github.com/maiieul) in [#9625](https://github.com/QwikDev/qwik/pull/9625))

- 🐞🩹 prevent malformed qwik-json from calling registered server functions while it is deserialized (by [@Varixo](https://github.com/Varixo) in [`6c086c6`](https://github.com/QwikDev/qwik/commit/6c086c647bc530b1e304a8d152d6fa4569b81e84))

- 🐞🩹 prevent malformed qwik-json from exhausting server memory or changing shared objects (by [@Varixo](https://github.com/Varixo) in [`e665568`](https://github.com/QwikDev/qwik/commit/e66556849da179381fdeceffc594e3af4b31d5be))

- 🐞🩹 prevent deeply nested qwik-json from using seconds of server cpu (by [@Varixo](https://github.com/Varixo) in [`f3198e9`](https://github.com/QwikDev/qwik/commit/f3198e9fc8e610c3f7b85fc7b5fcb88c25d451d7))

- 🐞🩹 prevent malformed qwik-json from crashing the server with an unhandled rejection (by [@Varixo](https://github.com/Varixo) in [`6374f06`](https://github.com/QwikDev/qwik/commit/6374f0682359efed79b771fa52e83cd707a5cf0b))

- 🐞🩹 prevent nested stores from causing exponential deserialization work (by [@Varixo](https://github.com/Varixo) in [`a4abcc1`](https://github.com/QwikDev/qwik/commit/a4abcc1ad08dbf91cf4984dca47dae02ea29e9fc))

- 🐞🩹 a computed object key in a reactive prop no longer throws a ReferenceError (by [@maiieul](https://github.com/maiieul) in [#9487](https://github.com/QwikDev/qwik/pull/9487))

- 🐞🩹 a signal read through a non-null assertion or cast no longer throws a ReferenceError (by [@maiieul](https://github.com/maiieul) in [#9487](https://github.com/QwikDev/qwik/pull/9487))

- perf: with the preloader on, a streaming page loads core as soon as a handler needs it (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- 🐞🩹 an event handler's code starts loading at the event, without waiting for core or the streamed state (by [@wmertens](https://github.com/wmertens) in [#9496](https://github.com/QwikDev/qwik/pull/9496))

- 🐞🩹 events fired while a page loads no longer report a false `sym:` error when a navigation cuts off the load (by [@rapporian](https://github.com/rapporian) in [#9677](https://github.com/QwikDev/qwik/pull/9677))

- 🐞🩹 show completed updates without waiting for unrelated component code (by [@Varixo](https://github.com/Varixo) in [#9475](https://github.com/QwikDev/qwik/pull/9475))

- 🐞🩹 keep the scoped style class on elements rendered by inline components (for example `<Resource>`) when they render or re-render on the client (by [@tzdesign](https://github.com/tzdesign) in [#9483](https://github.com/QwikDev/qwik/pull/9483))

- 🐞🩹 content projected into a Slot that is removed and shown again no longer keeps a second running copy or shows stale data (by [@rapporian](https://github.com/rapporian) in [#9671](https://github.com/QwikDev/qwik/pull/9671))

- 🐞🩹 member reads keep their values across writes in optimized code (by [@Varixo](https://github.com/Varixo) in [#9604](https://github.com/QwikDev/qwik/pull/9604))

- 🐞🩹 keep projected content in place when preceding keys change (by [@ZainnQureshii](https://github.com/ZainnQureshii) in [#9503](https://github.com/QwikDev/qwik/pull/9503))

- 🐞🩹 building a library with `bind:value` or `bind:checked` failed with the TS optimizer (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- 🐞🩹 `migrate-v2` handles more deprecated and removed v1 APIs (by [@wmertens](https://github.com/wmertens) in [#9548](https://github.com/QwikDev/qwik/pull/9548))

- 🐞🩹 migrate-v2 no longer runs out of memory in large monorepos (by [@maiieul](https://github.com/maiieul) in [#9680](https://github.com/QwikDev/qwik/pull/9680))

- 🐞🩹 migrate-v2 restarts with more memory when the machine has it (by [@maiieul](https://github.com/maiieul) in [#9680](https://github.com/QwikDev/qwik/pull/9680))

- 🐞🩹 running migrate-v2 again migrates the files that still import Qwik 1 in an app already on v2 (by [@maiieul](https://github.com/maiieul) in [#9680](https://github.com/QwikDev/qwik/pull/9680))

- 🐞🩹 update mixed sync and async computeds when tracked dependencies change (by [@Varixo](https://github.com/Varixo) in [#9662](https://github.com/QwikDev/qwik/pull/9662))

- perf: the router loads as one chunk with the page, so a navigation or a form action no longer waits for it (by [@maiieul](https://github.com/maiieul) in [#9623](https://github.com/QwikDev/qwik/pull/9623))

- perf: JavaScript loaded with the page no longer competes with the LCP image (by [@maiieul](https://github.com/maiieul) in [#9626](https://github.com/QwikDev/qwik/pull/9626))

- 🐞🩹 clean up invalidated tasks without waiting for stale work (by [@akasakariko](https://github.com/akasakariko) in [#9630](https://github.com/QwikDev/qwik/pull/9630))

- 🐞🩹 avoid extra sibling scripts during dev hmr (by [@azizu06](https://github.com/azizu06) in [#9577](https://github.com/QwikDev/qwik/pull/9577))

- perf: more chunks are preloaded ahead of time, handlers first (by [@maiieul](https://github.com/maiieul) in [#9537](https://github.com/QwikDev/qwik/pull/9537))

- 🐞🩹 a build base holding `</script>` or a quote broke the preloader's inline scripts (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- 🐞🩹 the preloader fetches equally likely bundles in the order the page hints them (by [@wmertens](https://github.com/wmertens) in [#9519](https://github.com/QwikDev/qwik/pull/9519))

- 🐞🩹 highest priority chunks were preloaded at low priority after a lower preload hint (by [@maiieul](https://github.com/maiieul) in [#9410](https://github.com/QwikDev/qwik/pull/9410))

- 🐞🩹 a preload that fails is tried again once, and again when the network comes back (by [@maiieul](https://github.com/maiieul) in [#9412](https://github.com/QwikDev/qwik/pull/9412))

- 🐞🩹 the preloader no longer fetches chunks of components the app doesn't use (by [@wmertens](https://github.com/wmertens) in [#9505](https://github.com/QwikDev/qwik/pull/9505))

- perf: handlers the user sees, hovers or focuses are preloaded first (by [@maiieul](https://github.com/maiieul) in [#9541](https://github.com/QwikDev/qwik/pull/9541))

- 🐞🩹 `/* @__PURE__ */` annotations no longer make the Vite plugin probe Qwik libraries for decorators (by [@wmertens](https://github.com/wmertens) in [#9494](https://github.com/QwikDev/qwik/pull/9494))

- 🐞🩹 every failed chunk download fires `qerror` and no longer triggers an error boundary (by [@maiieul](https://github.com/maiieul) in [#9591](https://github.com/QwikDev/qwik/pull/9591))

- 🐞🩹 a `qerror` listener that fails no longer fires `qerror` again in a loop (by [@maiieul](https://github.com/maiieul) in [#9592](https://github.com/QwikDev/qwik/pull/9592))

- 🐞🩹 the optimizer created a module's qrls before the statements above them had run (by [@wmertens](https://github.com/wmertens) in [#9549](https://github.com/QwikDev/qwik/pull/9549))

- 🐞🩹 writing a state property such as `0note` no longer replaces a root (by [@wmertens](https://github.com/wmertens) in [#9493](https://github.com/QwikDev/qwik/pull/9493))

- 🐞🩹 prevent unintended server-prefixed functions from becoming callable remotely (by [@Varixo](https://github.com/Varixo) in [`1dfe56d`](https://github.com/QwikDev/qwik/commit/1dfe56d3e34dd41b03163864278fe53436932901))

- 🐞🩹 an app's own `codeSplitting` group that matched Qwik's files left the page without its qwikloader and its preloader (by [@maiieul](https://github.com/maiieul) in [#9658](https://github.com/QwikDev/qwik/pull/9658))

- 🐞🩹 production SSR threw a missing chunk error for qrls of imported functions, like `$(importedFn)` (by [@wmertens](https://github.com/wmertens) in [#9529](https://github.com/QwikDev/qwik/pull/9529))

- 🐞🩹 prevent stale fields and cache mutations in resource results (by [@Varixo](https://github.com/Varixo) in [#9567](https://github.com/QwikDev/qwik/pull/9567))

- Preserve projected slot content when a reused JSXOutput is rendered by a remounted component. (by [@fixfon](https://github.com/fixfon) in [#9397](https://github.com/QwikDev/qwik/pull/9397))

- 🐞🩹 `useStore` returns the store it is given instead of wrapping it in another store (by [@wmertens](https://github.com/wmertens) in [#9493](https://github.com/QwikDev/qwik/pull/9493))

- 🐞🩹 the server manifest now includes the bundle graph it declares (by [@wmertens](https://github.com/wmertens) in [#9490](https://github.com/QwikDev/qwik/pull/9490))

- perf: the server and serializer bundles share core's code instead of copying it (by [@wmertens](https://github.com/wmertens) in [#9406](https://github.com/QwikDev/qwik/pull/9406))

- 🐞🩹 the optimizer now emits `_jsxSplit` for dynamic JSX tags with `on*$` props (including shorthand `{ onClick$ }`, lowercase `onclick$` and computed keys), so event listeners are registered when the tag is a string at runtime. `passive:*` directives on such tags are kept too. A computed string event key like `['onClick$']` in `jsx()` props is now handled like `onClick$`. (by [@fixfon](https://github.com/fixfon) in [#9356](https://github.com/QwikDev/qwik/pull/9356))

- 🐞🩹 reduce preloader size and unused graph initialization work (by [@maiieul](https://github.com/maiieul) in [#9479](https://github.com/QwikDev/qwik/pull/9479))

- 🐞🩹 running a task or computed no longer loads its component's render code (by [@maiieul](https://github.com/maiieul) in [#9477](https://github.com/QwikDev/qwik/pull/9477))

- perf: ssrPreloads links the bundles the preloader would fetch first, ranked by probability (by [@wmertens](https://github.com/wmertens) in [#9520](https://github.com/QwikDev/qwik/pull/9520))

- 🐞🩹 keep static attribute bindings out of streamed segment state (by [@akasakariko](https://github.com/akasakariko) in [#9631](https://github.com/QwikDev/qwik/pull/9631))

- 🐞🩹 prevent client disconnects from crashing streamed SSR servers (by [@Varixo](https://github.com/Varixo) in [`abc25dd`](https://github.com/QwikDev/qwik/commit/abc25ddaf1dda7c62a3667022c69181e841bd93b))

- 🐞🩹 useStyles$ styles could come out empty in production builds (by [@wmertens](https://github.com/wmertens) in [#9523](https://github.com/QwikDev/qwik/pull/9523))

- 🐞🩹 the TS optimizer no longer hoists store reads that call an import into `_fnSignal` (by [@wmertens](https://github.com/wmertens) in [#9494](https://github.com/QwikDev/qwik/pull/9494))

- 🐞🩹 the TS optimizer keeps object keys inside computed keys of hoisted `_fnSignal` (by [@wmertens](https://github.com/wmertens) in [#9494](https://github.com/QwikDev/qwik/pull/9494))

- 🐞🩹 the TS optimizer no longer breaks a Qwik library's re-exported `isServer` or helper-named bindings (by [@wmertens](https://github.com/wmertens) in [#9494](https://github.com/QwikDev/qwik/pull/9494))

- 🐞🩹 same-file helpers with handlers or tasks no longer break with the TypeScript optimizer (by [@maiieul](https://github.com/maiieul) in [#9159](https://github.com/QwikDev/qwik/pull/9159))

- 🐞🩹 the TS optimizer no longer breaks modules that declare several constants in one statement (by [@wmertens](https://github.com/wmertens) in [#9494](https://github.com/QwikDev/qwik/pull/9494))

- 🐞🩹 the TS optimizer tracks signals read through `!`, `as` and `satisfies` in JSX (by [@wmertens](https://github.com/wmertens) in [#9494](https://github.com/QwikDev/qwik/pull/9494))

- 🐞🩹 visible task chunks below the fold are preloaded (by [@maiieul](https://github.com/maiieul) in [#9616](https://github.com/QwikDev/qwik/pull/9616))

- 🐞🩹 a visible task whose element is removed while its trigger loads no longer logs a Q24 error (by [@rapporian](https://github.com/rapporian) in [#9678](https://github.com/QwikDev/qwik/pull/9678))

- 🐞🩹 `maxIdlePreloads: 0` turns speculative preloading off instead of being ignored (by [@maiieul](https://github.com/maiieul) in [#9534](https://github.com/QwikDev/qwik/pull/9534))

- Updated dependencies [[`8df62e9`](https://github.com/QwikDev/qwik/commit/8df62e90da501f00896126bd96b4499bd54318c1), [`ce30588`](https://github.com/QwikDev/qwik/commit/ce30588314660c2b8c46f33a33a840a4b9d29ca6), [`6a1b1f0`](https://github.com/QwikDev/qwik/commit/6a1b1f01bb71bac7a35cfd36c75196057210977b), [`609b5a8`](https://github.com/QwikDev/qwik/commit/609b5a8e8a70dfff2edd6db4a31dfd1b82da239f), [`ffa2938`](https://github.com/QwikDev/qwik/commit/ffa293805f122b229d657be45f65013e78ed25a2), [`fecd951`](https://github.com/QwikDev/qwik/commit/fecd951c8f7a415b58b6cfca0caa66bb4240101c), [`27b694e`](https://github.com/QwikDev/qwik/commit/27b694ef645b05e5a151f03f5a4b336379306d42)]:
  - @qwik.dev/optimizer@3.0.0-rc.12

## 2.0.0-rc.5

### Minor Changes

- ✨ running `migrate-v2` on a v2 app updates it to the current release (by [@wmertens](https://github.com/wmertens) in [#9185](https://github.com/QwikDev/qwik/pull/9185))

- ✨ `migrate-v2` bundles libraries built with Qwik 1 on the server (by [@wmertens](https://github.com/wmertens) in [#9185](https://github.com/QwikDev/qwik/pull/9185))

- ✨ `migrate-v2` overrides `@builder.io/qwik` with v2 for libraries built with Qwik 1 (by [@wmertens](https://github.com/wmertens) in [#9185](https://github.com/QwikDev/qwik/pull/9185))

### Patch Changes

- 🐞🩹 skip renders that read a cancelled async signal until it has a value (by [@Varixo](https://github.com/Varixo) in [#9300](https://github.com/QwikDev/qwik/pull/9300))

- 🐞🩹 prevent synchronous async signal results from blocking settled reads (by [@Varixo](https://github.com/Varixo) in [#9300](https://github.com/QwikDev/qwik/pull/9300))

- 🐞🩹 dev server crash on StackBlitz with `createOptimizer is not a constructor` (by [@wmertens](https://github.com/wmertens) in [#9405](https://github.com/QwikDev/qwik/pull/9405))

- 🐞🩹 render `true` attributes as empty on the client, matching SSR (by [@intellix](https://github.com/intellix) in [#9355](https://github.com/QwikDev/qwik/pull/9355))

- 🐞🩹 tables with event handlers on `<colgroup>` no longer get split during SSR (by [@wmertens](https://github.com/wmertens) in [#9377](https://github.com/QwikDev/qwik/pull/9377))

- 🐞🩹 ssr no longer fails on deep props over objects holding functions (by [@intellix](https://github.com/intellix) in [#9302](https://github.com/QwikDev/qwik/pull/9302))

- 🐞🩹 a page that crashed before sending content answered 200 instead of 500 (by [@maiieul](https://github.com/maiieul) in [#9348](https://github.com/QwikDev/qwik/pull/9348))

- 🐞🩹 run client build without fetching an unrelated package (by [@Varixo](https://github.com/Varixo) in [`ecf178f`](https://github.com/QwikDev/qwik/commit/ecf178fd70cbb5619fbe6dda1d6364c851350ff8))

- fix(cli): wait for an integration's `postInstall` script to finish before `qwik add` exits, and report when it fails (by [@ankur-arch](https://github.com/ankur-arch) in [#9371](https://github.com/QwikDev/qwik/pull/9371))

- 🐞🩹 keep siblings after an empty list when a component re-renders (by [@Varixo](https://github.com/Varixo) in [#9372](https://github.com/QwikDev/qwik/pull/9372))

- 🐞🩹 `useOn` no longer drops the element's own handler for the same event (by [@ybai08](https://github.com/ybai08) in [#9324](https://github.com/QwikDev/qwik/pull/9324))

- 🐞🩹 keyed list re-render after resume no longer duplicates or drops the SSR-shared text of keyed fragments (by [@omerman](https://github.com/omerman) in [#9368](https://github.com/QwikDev/qwik/pull/9368))

- 🐞🩹 inserting a new node without children no longer recreates the next sibling's children (by [@yiannis-psomadelis](https://github.com/yiannis-psomadelis) in [#9315](https://github.com/QwikDev/qwik/pull/9315))

- perf: browser apps load the serializer only with segments that need it (by [@Varixo](https://github.com/Varixo) in [#9323](https://github.com/QwikDev/qwik/pull/9323))

- 🐞🩹 preserve loop handler captures across scopes and assignments (by [@tuurbo](https://github.com/tuurbo) in [#9307](https://github.com/QwikDev/qwik/pull/9307))

- 🐞🩹 settle failed action submissions and prevent duplicate form requests (by [@Varixo](https://github.com/Varixo) in [#9275](https://github.com/QwikDev/qwik/pull/9275))

- 🐞🩹 preserve computed failures when thrown values are falsy (by [@Varixo](https://github.com/Varixo) in [#9300](https://github.com/QwikDev/qwik/pull/9300))

- 🐞🩹 `<Pending>` and `<Catch>` content resolving inside an `<svg>` is no longer misplaced (by [@ybai08](https://github.com/ybai08) in [#9322](https://github.com/QwikDev/qwik/pull/9322))

- 🐞🩹 remove unused callbacks retained after moving helpers into segments (by [@Varixo](https://github.com/Varixo) in [#9380](https://github.com/QwikDev/qwik/pull/9380))

- 🐞🩹 a conditional element no longer moves to the end of its parent after resume (by [@yiannis-psomadelis](https://github.com/yiannis-psomadelis) in [#9313](https://github.com/QwikDev/qwik/pull/9313))

- 🐞🩹 debug builds show readable names for event handler and visible task chunks (by [@maiieul](https://github.com/maiieul) in [#9386](https://github.com/QwikDev/qwik/pull/9386))

- 🐞🩹 `useVisibleTask$` cleanups now run when a component is removed while it is about to re-render (for example, a `usePreventNavigate$` handler is now unregistered). (by [@omerman](https://github.com/omerman) in [#9345](https://github.com/QwikDev/qwik/pull/9345))

- 🐞🩹 prevent user text from breaking serialized state scripts (by [@Varixo](https://github.com/Varixo) in [`f227fe4`](https://github.com/QwikDev/qwik/commit/f227fe4751ec3fda64e4ca2e68a9841cf5d7a6e6))

- 🐞🩹 bundle image-size 2.0.4 to address its denial-of-service advisories (by [@wmertens](https://github.com/wmertens) in [#9296](https://github.com/QwikDev/qwik/pull/9296))

- 🐞🩹 debug builds shorten chunk file names that would pass file system limits (by [@maiieul](https://github.com/maiieul) in [#9386](https://github.com/QwikDev/qwik/pull/9386))

- 🐞🩹 keep event-only QRL dependencies outside component render chunks (by [@Varixo](https://github.com/Varixo) in [#9309](https://github.com/QwikDev/qwik/pull/9309))

- 🐞🩹 dynamic `import()` of a css file no longer points to a missing chunk in production builds (by [@gioboa](https://github.com/gioboa) in [#9299](https://github.com/QwikDev/qwik/pull/9299))

- 🐞🩹 resolve default entries consistently from the configured source directory (by [@tscpp](https://github.com/tscpp) in [#9152](https://github.com/QwikDev/qwik/pull/9152))

- 🐞🩹 `track()` returns the value type for a `ReadonlySignal` (by [@Varixo](https://github.com/Varixo) in [#9340](https://github.com/QwikDev/qwik/pull/9340))

- 🐞🩹 the TypeScript optimizer now handles destructured props used as JSX tags or shadowed by a local of the same name (by [@maiieul](https://github.com/maiieul) in [#9127](https://github.com/QwikDev/qwik/pull/9127))

- 🐞🩹 `useOn` handlers no longer pile up on a JSX node reused across renders (by [@ybai08](https://github.com/ybai08) in [#9324](https://github.com/QwikDev/qwik/pull/9324))

- 🐞🩹 run resumed visible tasks only after the render they depend on commits (by [@Varixo](https://github.com/Varixo) in [#9305](https://github.com/QwikDev/qwik/pull/9305))

- 🐞🩹 QRL segments failing to load on vitest's warm module cache (by [@Varixo](https://github.com/Varixo) in [#9381](https://github.com/QwikDev/qwik/pull/9381))

- Updated dependencies [[`0e88000`](https://github.com/QwikDev/qwik/commit/0e88000819435e4f87112a97a3452558a138596c), [`5248e3b`](https://github.com/QwikDev/qwik/commit/5248e3b8aa31385bf609cd15c3d896a6a8164168), [`88d5c81`](https://github.com/QwikDev/qwik/commit/88d5c815cc3c02bdf256b00084a9296c8dd21b54)]:
  - @qwik.dev/optimizer@2.1.0-rc.11

## 2.0.0-rc.4

### Minor Changes

- ✨ `migrate-v2` now includes all v1 migrations and runs with `npx @qwik.dev/core@latest migrate-v2`. (by [@wmertens](https://github.com/wmertens) in [#9178](https://github.com/QwikDev/qwik/pull/9178))

### Patch Changes

- 🐞🩹 reject oversized or malformed BigInt values in serialized state (by [@Varixo](https://github.com/Varixo) in [`271d87f`](https://github.com/QwikDev/qwik/commit/271d87fd1aac314dbafb330939d4eb763a7a7d79))

- 🐞🩹 a resumed child component rerenders when its props change (by [@yiannis-psomadelis](https://github.com/yiannis-psomadelis) in [#9272](https://github.com/QwikDev/qwik/pull/9272))

- 🐞🩹 click-to-source now finds elements created in the browser during dev (by [@Aejkatappaja](https://github.com/Aejkatappaja) in [#9210](https://github.com/QwikDev/qwik/pull/9210))

- 🐞🩹 SSR subscribes qwikloader to event names as soon as their elements render, so interactions during streaming are not lost (by [@Varixo](https://github.com/Varixo) in [#9226](https://github.com/QwikDev/qwik/pull/9226))

- 🐞🩹 preserve resumed state when pending segments finish before the shell (by [@Varixo](https://github.com/Varixo) in [#9254](https://github.com/QwikDev/qwik/pull/9254))

- 🐞🩹 rewrite destructured props used as computed keys in nested closures (by [@Varixo](https://github.com/Varixo) in [#9215](https://github.com/QwikDev/qwik/pull/9215))

- 🐞🩹 preserve zero content in streamed pending boundaries (by [@Varixo](https://github.com/Varixo) in [#9280](https://github.com/QwikDev/qwik/pull/9280))

- 🐞🩹 defer visible tasks inside unclaimed projections (by [@Varixo](https://github.com/Varixo) in [#9029](https://github.com/QwikDev/qwik/pull/9029))

- 🐞🩹 computed signals recompute once and without stale sources in diamond dependency graphs (by [@Varixo](https://github.com/Varixo) in [#9212](https://github.com/QwikDev/qwik/pull/9212))

- 🐞🩹 inserting a component no longer drops the next sibling's signal bindings (by [@ybai08](https://github.com/ybai08) in [#9230](https://github.com/QwikDev/qwik/pull/9230))

- 🐞🩹 removing or reordering elements no longer re-inserts the siblings that stay in place (by [@ybai08](https://github.com/ybai08) in [#9229](https://github.com/QwikDev/qwik/pull/9229))

- 🐞🩹 preserve shared objects without retaining completed streaming state (by [@Varixo](https://github.com/Varixo) in [#9258](https://github.com/QwikDev/qwik/pull/9258))

- 🐞🩹 re-export `createOptimizer` from `@qwik.dev/core/optimizer` so the runtime exports match the published types (and the v1 contract where `@builder.io/qwik/optimizer` exported it). (by [@A-Raphie](https://github.com/A-Raphie) in [#9248](https://github.com/QwikDev/qwik/pull/9248))

- 🐞🩹 a throw inside out-of-order `<Pending>` content no longer crashes the server (by [@Varixo](https://github.com/Varixo) in [`75454ad`](https://github.com/QwikDev/qwik/commit/75454ad87e23f8b00334350c6fa554e7baf803a3))

- 🐞🩹 the preloader applies hints sent before it loaded, and holds speculative preloads while needed bundles load (by [@Varixo](https://github.com/Varixo) in [#9223](https://github.com/QwikDev/qwik/pull/9223))

- 🐞🩹 editing a plainly imported css file no longer reloads the page (by [@jantimon](https://github.com/jantimon) in [#9269](https://github.com/QwikDev/qwik/pull/9269))

- 🐞🩹 a component serialized twice no longer resumes without its render function (by [@yiannis-psomadelis](https://github.com/yiannis-psomadelis) in [#9272](https://github.com/QwikDev/qwik/pull/9272))

- 🐞🩹 preserve pre-resume interactions on WebKit while HTML streaming stalls. (by [@akasakariko](https://github.com/akasakariko) in [#9208](https://github.com/QwikDev/qwik/pull/9208))

  The default `module` qwikloader strategy now starts the loader from a small inline bootstrap script instead of an external `<script type="module" src>` tag. The bootstrap receives the CSP nonce like other Qwik inline scripts, so nonce-based policies keep working. Deployments that allow inline scripts by hash instead (for example `script-src 'self'` plus a fixed list of `'sha256-...'` hashes) must add a hash for the new bootstrap script, otherwise the browser will block it.

- 🐞🩹 keep resolved pending content visible after parent updates (by [@Varixo](https://github.com/Varixo) in [#9280](https://github.com/QwikDev/qwik/pull/9280))

- 🐞🩹 preserve child state and prop bindings after parent updates (by [@Varixo](https://github.com/Varixo) in [#9280](https://github.com/QwikDev/qwik/pull/9280))

- 🐞🩹 isolate subscriptions between pending boundaries sharing reactive state (by [@Varixo](https://github.com/Varixo) in [#9258](https://github.com/QwikDev/qwik/pull/9258))

- 🐞🩹 keep client-only callbacks outside smart render bundles (by [@Varixo](https://github.com/Varixo) in [#9263](https://github.com/QwikDev/qwik/pull/9263))

- 🐞🩹 with the TypeScript optimizer, elements with spread props and a `key` no longer lose children or props, or throw `_createElement is not defined` (by [@maiieul](https://github.com/maiieul) in [#9107](https://github.com/QwikDev/qwik/pull/9107))

- 🐞🩹 the TypeScript optimizer keeps outer loop items in scope for handlers in nested loops (by [@SahinurDEV](https://github.com/SahinurDEV) in [#9231](https://github.com/QwikDev/qwik/pull/9231))

- 🐞🩹 a component prop derived from a computed no longer goes stale when that computed first reads a lazy QRL during an update (by [@intellix](https://github.com/intellix) in [#9285](https://github.com/QwikDev/qwik/pull/9285))

- Updated dependencies [[`51dc669`](https://github.com/QwikDev/qwik/commit/51dc6692c6b345caaf4767be4069ad6ddfa55225), [`42a901d`](https://github.com/QwikDev/qwik/commit/42a901d3667c0b9d96e6e78f6d05e13eee979b50)]:
  - @qwik.dev/optimizer@2.1.0-rc.10

## 2.0.0-rc.3

### Patch Changes

- 🐞🩹 dangerouslySetInnerHTML from an async value renders as content instead of an attribute (by [@intellix](https://github.com/intellix) in [#9194](https://github.com/QwikDev/qwik/pull/9194))

- 🐞🩹 null-valued props spread into a component are no longer dropped (by [@intellix](https://github.com/intellix) in [#9193](https://github.com/QwikDev/qwik/pull/9193))

- 🐞🩹 out-of-order Pending segments no longer break resume when a later segment shares their state (by [@Varixo](https://github.com/Varixo) in [#9197](https://github.com/QwikDev/qwik/pull/9197))

- 🐞🩹 run nested visible task cleanups when removing parent components (by [@Varixo](https://github.com/Varixo) in [#9206](https://github.com/QwikDev/qwik/pull/9206))

- 🐞🩹 a failed event-handler chunk import after resume is now reported as an `importError` `qerror` (like qwikloader) instead of rendering the raw "Failed to fetch dynamically imported module" message in the nearest `<ErrorBoundary>` (by [@akasakariko](https://github.com/akasakariko) in [#9180](https://github.com/QwikDev/qwik/pull/9180))

- 🐞🩹 unchanged style and class objects no longer rewrite the attribute on re-render (by [@intellix](https://github.com/intellix) in [#9192](https://github.com/QwikDev/qwik/pull/9192))

## 2.0.0-rc.2

### Patch Changes

- 🐞🩹 dev server image auto fix endpoint accepted cross-site requests and paths outside `src` (by [@Varixo](https://github.com/Varixo) in [`9ef4079`](https://github.com/QwikDev/qwik/commit/9ef40794be3ca6d0f7a6001d14b5afa3e69f07c5))

- 🐞🩹 ssr attribute names containing a carriage return are rejected (by [@Varixo](https://github.com/Varixo) in [`ea4ebd4`](https://github.com/QwikDev/qwik/commit/ea4ebd4c950513c4104f1dbd2e578847256b9875))

## 2.0.0-rc.1

### Patch Changes

- 🐞🩹 preserve state identities when streaming vnode patches between segments (by [@Varixo](https://github.com/Varixo) in [#9170](https://github.com/QwikDev/qwik/pull/9170))

- 🐞🩹 adding spread props to a component first rendered without them no longer throws (by [@intellix](https://github.com/intellix) in [#9140](https://github.com/QwikDev/qwik/pull/9140))

- Add type declarations for the `commandfor` attribute on buttons. (by [@tscpp](https://github.com/tscpp) in [#9105](https://github.com/QwikDev/qwik/pull/9105))

- 🐞🩹 components after an out-of-order segment's parent element stay interactive after resume (by [@intellix](https://github.com/intellix) in [#9143](https://github.com/QwikDev/qwik/pull/9143))

- 🐞🩹 `[object Promise]` error on resume when a streamed `<Pending>` attribute reads a computed (by [@Varixo](https://github.com/Varixo) in [#9147](https://github.com/QwikDev/qwik/pull/9147))

- 🐞🩹 `SSRComment` data could close the comment early and inject markup (by [@Varixo](https://github.com/Varixo) in [`3a38a40`](https://github.com/QwikDev/qwik/commit/3a38a4014b49002d9d03751560f3da3a9cd58a8e))

- 🐞🩹 the TypeScript optimizer no longer turns `<title>` into a prop read when a destructured prop is named `title` (by [@maiieul](https://github.com/maiieul) in [#9126](https://github.com/QwikDev/qwik/pull/9126))

- 🐞🩹 the TypeScript optimizer now handles JSX tag names like `<ui.Home />` the same way as the Rust optimizer (by [@maiieul](https://github.com/maiieul) in [#9126](https://github.com/QwikDev/qwik/pull/9126))

- 🐞🩹 `useVisibleTask$` no longer runs twice when invalidated twice before running (by [@intellix](https://github.com/intellix) in [#9145](https://github.com/QwikDev/qwik/pull/9145))

- 🐞🩹 `waitForDrain` waits for a render to be scheduled when a timeout is passed (by [@Varixo](https://github.com/Varixo) in [#9149](https://github.com/QwikDev/qwik/pull/9149))

## 2.0.0-rc.0

### Patch Changes

- 🛠 v2 release candidates, installable with `npm create qwik@rc` (by [@maiieul](https://github.com/maiieul) in [#9101](https://github.com/QwikDev/qwik/pull/9101))

## 2.0.0-beta.47

### Patch Changes

- 🐞🩹 avoid quadratic SSR work for sibling inline components (by [@Varixo](https://github.com/Varixo) in [#9093](https://github.com/QwikDev/qwik/pull/9093))

## 2.0.0-beta.46

### Minor Changes

- ✨ `<Pending>` takes its fallback as `fallback$`, like `<Catch>`. (by [@maiieul](https://github.com/maiieul) in [#9045](https://github.com/QwikDev/qwik/pull/9045))

- ✨ expose experimental computed pending and error states (by [@Varixo](https://github.com/Varixo) in [#9037](https://github.com/QwikDev/qwik/pull/9037))

- ✨ rename the experimental `<Suspense>` and `<ErrorBoundary>` to `<Pending>` and `<Catch>`, enabled with the `pendingBoundary` and `catchBoundary` flags. The render result's `errorBoundaryCaught` is now `hasCaughtError`. (by [@maiieul](https://github.com/maiieul) in [#9043](https://github.com/QwikDev/qwik/pull/9043))

- ✨ qwik libraries no longer need `ssr.noExternal`; production servers load them from `node_modules` (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

### Patch Changes

- 🐞🩹 components that only render a `<Pending>` can re-render after out-of-order resume (by [@wmertens](https://github.com/wmertens) in [#9073](https://github.com/QwikDev/qwik/pull/9073))

- 🐞🩹 loading a second qwik version on the server now fails instead of logging (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

- 🐞🩹 event handler crashing when it captures a const alias in hoist builds (by [@wmertens](https://github.com/wmertens) in [#9071](https://github.com/QwikDev/qwik/pull/9071))

- 🐞🩹 legacy typescript decorators inside qrl segments are now transpiled (by [@wmertens](https://github.com/wmertens) in [#9076](https://github.com/QwikDev/qwik/pull/9076))

- 🐞🩹 SSR render time grew quadratically with many sibling components using `<Slot/>` (by [@wmertens](https://github.com/wmertens) in [#9068](https://github.com/QwikDev/qwik/pull/9068))

- 🐞🩹 streamed nested containers stay interactive after the outer container resumes (by [@wmertens](https://github.com/wmertens) in [#9073](https://github.com/QwikDev/qwik/pull/9073))

- 🐞🩹 types now resolve with typescript `moduleResolution: node16` (by [@wmertens](https://github.com/wmertens) in [#9070](https://github.com/QwikDev/qwik/pull/9070))

- 🐞🩹 development builds preload the core bundle from the build folder (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

- 🐞🩹 keep vnode data patches from leaking into content after their container (by [@wmertens](https://github.com/wmertens) in [#9073](https://github.com/QwikDev/qwik/pull/9073))

- 🐞🩹 keep the preloader out of the core startup chunk without losing early preload hints. (by [@maiieul](https://github.com/maiieul) in [#9019](https://github.com/QwikDev/qwik/pull/9019))

- 🐞🩹 wait for the first paint before starting the preloader. (by [@maiieul](https://github.com/maiieul) in [#9021](https://github.com/QwikDev/qwik/pull/9021))

- 🐞🩹 stop speculative preload links from competing with the initial page render. (by [@maiieul](https://github.com/maiieul) in [#9020](https://github.com/QwikDev/qwik/pull/9020))

- 🐞🩹 task that invalidates its own tracked signal now reruns (by [@Varixo](https://github.com/Varixo) in [#9026](https://github.com/QwikDev/qwik/pull/9026))

- 🐞🩹 `<Catch>` reset and re-render work across resumed out-of-order content (by [@wmertens](https://github.com/wmertens) in [#9073](https://github.com/QwikDev/qwik/pull/9073))

- 🐞🩹 same-version qwik copies on the server share their runtime state (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

- 🐞🩹 support :global selectors in nested scoped CSS rules (by [@Varixo](https://github.com/Varixo) in [#9030](https://github.com/QwikDev/qwik/pull/9030))

## 2.0.0-beta.45

## 2.0.0-beta.44

### Major Changes

- refactor: hide `pending` and `error` from public computed and loader signal types (by [@Varixo](https://github.com/Varixo) in [#9013](https://github.com/QwikDev/qwik/pull/9013))

### Minor Changes

- ✨ the optimizer runs transforms in worker threads, isolating memory and parallelizing builds (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- ✨ the Rust optimizer is now an optional peer dependency, installed only if you set `tsOptimizer: false` (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- ✨ `QWIK_OPTIMIZER=ts|rust` overrides the `tsOptimizer` plugin option to test a project on the other optimizer (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- ✨ `QWIK_TS_OPTIMIZER_RAW_TRANSFER` controls the TypeScript optimizer's raw-transfer parsing, which now stays off on hosts with too little memory for it (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- ✨ add `tsOptimizer` flag to qwikVite, selecting the TypeScript optimizer by default (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

### Patch Changes

- 🐞🩹 `cleanup` from the async signal compute context works when destructured (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 prevent development image tooling from requesting private network resources (by [@gioboa](https://github.com/gioboa) in [`cd3f0e3`](https://github.com/QwikDev/qwik/commit/cd3f0e3db01f07568dc30956d08a15f54c50bd8e))

- 🐞🩹 preserve captured qrl declaration order (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 build constants in shorthand object properties fold to `key: value` instead of corrupting the key (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 un-exported route loaders and actions no longer break the build (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 preserve async request and locale context on edge runtimes (by [@Varixo](https://github.com/Varixo) in [#8999](https://github.com/QwikDev/qwik/pull/8999))

- 🐞🩹 onQVisible$ now fires for elements rendered on the client (by [@maiieul](https://github.com/maiieul) in [#8988](https://github.com/QwikDev/qwik/pull/8988))

- 🐞🩹 honour a JSDoc-style `@jsxImportSource` pragma, and survive a failed raw-transfer allocation (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 hoisted signal functions could reference the wrong body in multi-component files (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 components referenced as JSX tags inside function scopes are captured like any other binding (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 files without any $ extraction no longer lose module-level declarations (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 arguments after a $ closure (e.g. task options) are no longer dropped (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 SSR and client builds now assign identical JSX keys, preventing full subtree recreation on first rerender (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 stop letting regex pre-checks decide whether the TS strip and constant folding run (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 statement labels no longer pull same-named module variables into segments (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 tasks tracking a prop expression stopped running after repeated parent renders (by [@Varixo](https://github.com/Varixo) in [#9011](https://github.com/QwikDev/qwik/pull/9011))

- 🐞🩹 preserve nested optimizer call boundaries (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 drop code a folded isServer/isBrowser branch made unreachable, so server-only imports leave the client bundle (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 passive event scopes survive the server build's handler rewrite (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 preloader no longer follows user dynamic imports, only qrl edges (by [@Varixo](https://github.com/Varixo) in [#9005](https://github.com/QwikDev/qwik/pull/9005))

- 🐞🩹 serialized q:ps capture arrays follow the client's handler slot order on multi-handler elements (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 prevent infinite retries after component chunk imports fail (by [@Varixo](https://github.com/Varixo) in [#8998](https://github.com/QwikDev/qwik/pull/8998))

- 🐞🩹 qwik lifecycle events no longer delay the first user event behind their imports (by [@maiieul](https://github.com/maiieul) in [#9018](https://github.com/QwikDev/qwik/pull/9018))

- 🐞🩹 ref props are no longer hoisted into read-only signals, and same-line spaces between sibling elements are preserved (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- perf: cut optimizer wall time ~18% by reusing parses and rewriting the code/comment blanking pass (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 client-rendered useVisibleTask$ now waits for visibility instead of running eagerly (by [@maiieul](https://github.com/maiieul) in [#8988](https://github.com/QwikDev/qwik/pull/8988))

- 🐞🩹 props spread after a named prop now overrides it, including with multiple spreads (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 await asynchronous computations on streamed server nodes (by [@Varixo](https://github.com/Varixo) in [#8998](https://github.com/QwikDev/qwik/pull/8998))

- 🐞🩹 serialized reactive expressions no longer leak typescript casts into browser scripts (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 stripped loop event handlers no longer lose their lexical captures (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 prevent stale loader and action results during route transitions (by [@Varixo](https://github.com/Varixo) in [#9006](https://github.com/QwikDev/qwik/pull/9006))

- 🐞🩹 keep CRLF sources and third-party `$` marker packages correct in segments (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 restore the Rust optimizer as the default (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 prevent stalled renders when suspended tasks encounter rejected promises (by [@Varixo](https://github.com/Varixo) in [#8998](https://github.com/QwikDev/qwik/pull/8998))

- 🐞🩹 don't declare the private ts-optimizer as a dependency, it is bundled into core/optimizer (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 the TypeScript optimizer keeps aliased `$ as name` imports from non-Qwik modules (by [@Varixo](https://github.com/Varixo) in [#9006](https://github.com/QwikDev/qwik/pull/9006))

- 🐞🩹 the TypeScript optimizer keeps captures of `$()` component props used outside a `$` boundary (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 the TypeScript optimizer no longer hoists `useHook().value` into a lazily run signal wrapper (by [@Varixo](https://github.com/Varixo) in [#9006](https://github.com/QwikDev/qwik/pull/9006))

- 🐞🩹 the TypeScript optimizer keeps the moved-captures marker on library-mode event handlers (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 the TypeScript optimizer parenthesizes object and function branches left by nested constant folds (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 the TypeScript optimizer no longer fails on constant ternaries whose kept branch contains further constant folds (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 the TypeScript optimizer groups a component's segments into one chunk in production builds (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 the TypeScript optimizer no longer wires several stripped route loaders to the same client QRL (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 TypeScript optimizer worker threads no longer reserve gigabytes of memory that break child process spawning in builds (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 the TypeScript optimizer no longer binds a top-level `worker$` to a stripped loader's client QRL (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 string-keyed prop destructures, multi-capital event names, and manual qrl captures no longer break the transform (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 withLocale() keeps the locale across await when AsyncLocalStorage is missing. (by [@xia-chao](https://github.com/xia-chao) in [#9008](https://github.com/QwikDev/qwik/pull/9008))

- 🐞🩹 worker qrl chunk rewrite no longer breaks on escaped quotes (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- Updated dependencies [[`7f59af3`](https://github.com/QwikDev/qwik/commit/7f59af37edf165d03a724d633e022dd03d79c5a7), [`dd75728`](https://github.com/QwikDev/qwik/commit/dd757289bf15bda9e7fecd6ca87cf02b261babee)]:
  - @qwik.dev/optimizer@2.1.0-beta.9

## 2.0.0-beta.43

### Patch Changes

- 🐞🩹 release task subscriptions when components are removed (by [@Varixo](https://github.com/Varixo) in [#8982](https://github.com/QwikDev/qwik/pull/8982))

- 🐞🩹 handle malformed images during dimension inspection (by [@gioboa](https://github.com/gioboa) in [#8969](https://github.com/QwikDev/qwik/pull/8969))

- 🐞🩹 a component without its own dom element no longer rebuilds its children on re-render and keeps its `useOn` document and window events (by [@wermetal](https://github.com/wermetal) in [#8981](https://github.com/QwikDev/qwik/pull/8981))

- 🐞🩹 keep sibling updates running after uncaught render errors (by [@Varixo](https://github.com/Varixo) in [#8976](https://github.com/QwikDev/qwik/pull/8976))

- Updated dependencies [[`1d62cd9`](https://github.com/QwikDev/qwik/commit/1d62cd929204e171ea85a6af927533490c3908d1)]:
  - @qwik.dev/optimizer@2.1.0-beta.8

## 2.0.0-beta.42

### Major Changes

- ✨ `<ErrorBoundary>` moves to `@qwik.dev/core` behind the experimental `errorBoundary` flag and `useErrorBoundary()` is removed. `fallback$` receives `(error, reset)`, `onError$` reports caught errors, and production redacts server-origin errors to a generic message + digest while client-origin errors render as thrown. (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

### Minor Changes

- ✨ `renderToStream` reports a pre-flush `<ErrorBoundary>` catch via `onBeforeFirstFlush`; the router sends `Cache-Control: no-store` for those pages and for error documents. (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

### Patch Changes

- 🐞🩹 redact server-origin errors when serializing errored async signals in production (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

- 🐞🩹 show the `Suspense` fallback when a suspending child is wrapped in an `ErrorBoundary`. (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

- 🐞🩹 a failed handler chunk import is no longer reported twice for streamed containers (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

## 2.0.0-beta.41

### Major Changes

- refactor: remove useAsync$ and createAsync$. Use useComputed$ or createComputed$ instead. (by [@Varixo](https://github.com/Varixo) in [#8941](https://github.com/QwikDev/qwik/pull/8941))

### Patch Changes

- refactor: remove unnecessary font preloading that negatively impacted performance (by [@Varixo](https://github.com/Varixo) in [#8942](https://github.com/QwikDev/qwik/pull/8942))

- 🐞🩹 preserve rest properties for plain objects (by [@wermetal](https://github.com/wermetal) in [#8937](https://github.com/QwikDev/qwik/pull/8937))

- 🐞🩹 widen the `vitest` peer range to `>=2 <5` so Vitest 4 no longer warns (by [@ixcans](https://github.com/ixcans) in [#8959](https://github.com/QwikDev/qwik/pull/8959))

## 2.0.0-beta.40

### Major Changes

- ✨ require Vite 8 and Rolldown. `manualChunks` is no longer supported because Qwik needs Rollup's `outputOpts.manualChunks.onlyExplicitManualChunks` which does not exist in Rolldown's `manualChunks` compatibility API. The qwikVite plugin now relies on Rolldown's equivalent `outputOpts.codeSplitting.includeDependenciesRecursively`. If you used Rollup's `manualChunks`, you need to update your code to Rolldown's `outputOpts.codeSplitting.groups` instead. (by [@maiieul](https://github.com/maiieul) in [#8909](https://github.com/QwikDev/qwik/pull/8909))

### Patch Changes

- Updated dependencies [[`5a824aa`](https://github.com/QwikDev/qwik/commit/5a824aad6f5aae07ec80db94bcc022e31d3ebfe5)]:
  - @qwik.dev/optimizer@2.1.0-beta.7

## 2.0.0-beta.39

### Major Changes

- ✨ replace the `allowStale` signal option with an explicit `.clear()` method (by [@wmertens](https://github.com/wmertens) in [#8904](https://github.com/QwikDev/qwik/pull/8904))

- ✨ remove `expires`/`poll`/`interval` from computed signals, use `usePoll` from `@qwik.dev/utils` instead (by [@wmertens](https://github.com/wmertens) in [#8904](https://github.com/QwikDev/qwik/pull/8904))

### Minor Changes

- breaking: show suspense fallbacks only during initial loading and remove `showStale` (by [@Varixo](https://github.com/Varixo) in [#8869](https://github.com/QwikDev/qwik/pull/8869))

### Patch Changes

- 🐞🩹 bundle-graph no longer drops reachable dependencies while it gets optimized to avoid transitive duplicates. (by [@maiieul](https://github.com/maiieul) in [#8907](https://github.com/QwikDev/qwik/pull/8907))

- 🐞🩹 support namespaced document and window event names (by [@Varixo](https://github.com/Varixo) in [#8920](https://github.com/QwikDev/qwik/pull/8920))

- 🐞🩹 render nested Each components on the server (by [@Varixo](https://github.com/Varixo) in [#8921](https://github.com/QwikDev/qwik/pull/8921))

- 🐞🩹 build optimizer before Vite ecosystem worker bundles (by [@gioboa](https://github.com/gioboa) in [#8905](https://github.com/QwikDev/qwik/pull/8905))

- 🐞🩹 avoid rerendering unchanged components after resume (by [@Varixo](https://github.com/Varixo) in [#8931](https://github.com/QwikDev/qwik/pull/8931))

- 🐞🩹 the minified build now emits valid `@__PURE__` annotations so downstream bundlers can tree-shake it (by [@maiieul](https://github.com/maiieul) in [#8908](https://github.com/QwikDev/qwik/pull/8908))

- 🐞🩹 handle async component rejections during SSR flushes. (by [@Varixo](https://github.com/Varixo) in [#8851](https://github.com/QwikDev/qwik/pull/8851))

- 🐞🩹 support Vite's Rolldown type definitions in the optimizer plugin (by [@gioboa](https://github.com/gioboa) in [#8874](https://github.com/QwikDev/qwik/pull/8874))

- 🐞🩹 avoid eager container resume for capture-free sibling handlers (by [@Varixo](https://github.com/Varixo) in [#8919](https://github.com/QwikDev/qwik/pull/8919))

- 🐞🩹 `<Link />` data prefetch doesn't fetch already present and still valid loader data (by [@wmertens](https://github.com/wmertens) in [#8870](https://github.com/QwikDev/qwik/pull/8870))

- 🐞🩹 report repeated qrl chunk load failures only once (by [@Varixo](https://github.com/Varixo) in [#8845](https://github.com/QwikDev/qwik/pull/8845))

- 🐞🩹 encode vnode metadata keys in script output. (by [@Varixo](https://github.com/Varixo) in [#8866](https://github.com/QwikDev/qwik/pull/8866))

- 🐞🩹 require noSerialize values to carry the marker brand (by [@Varixo](https://github.com/Varixo) in [#8867](https://github.com/QwikDev/qwik/pull/8867))

- 🐞🩹 avoid projecting HMR placeholders into nested components (by [@Varixo](https://github.com/Varixo) in [#8865](https://github.com/QwikDev/qwik/pull/8865))

- Updated dependencies [[`53231e8`](https://github.com/QwikDev/qwik/commit/53231e8cc638346c303c48f0ccb7807a81b09530)]:
  - @qwik.dev/optimizer@2.1.0-beta.6

## 2.0.0-beta.38

### Major Changes

- ✨ relocate built assets with output.assetFileNames; remove build.assetsDir handling (by [@maiieul](https://github.com/maiieul) in [#8817](https://github.com/QwikDev/qwik/pull/8817))

- 🐞🩹 sync computed$ errors also go in `.error` and also rethrow on `.value` read (by [@wmertens](https://github.com/wmertens) in [#8807](https://github.com/QwikDev/qwik/pull/8807))

### Minor Changes

- ✨ `useComputed$` accepts async functions and provides a compute context with `track()`; `useAsync$`, `createAsync$`, and `AsyncSignal` are deprecated in favor of it (by [@wmertens](https://github.com/wmertens) in [#8807](https://github.com/QwikDev/qwik/pull/8807))

- ✨ improve client resume responsiveness by splitting startup DOM processing into smaller tasks (by [@Varixo](https://github.com/Varixo) in [#8575](https://github.com/QwikDev/qwik/pull/8575))

- ✨ improve client resume responsiveness by splitting state processing into smaller tasks (by [@Varixo](https://github.com/Varixo) in [#8579](https://github.com/QwikDev/qwik/pull/8579))

- ✨ Add experimental `Show` control-flow component with `when$`, `then$`, and optional `else$` branches. (by [@Varixo](https://github.com/Varixo) in [#8624](https://github.com/QwikDev/qwik/pull/8624))

### Patch Changes

- 🐞🩹 preserve deferred attribute values during server rendering (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 preserve camelcase html attributes after client resume (by [@Varixo](https://github.com/Varixo) in [#8838](https://github.com/QwikDev/qwik/pull/8838))

- 🐞🩹 validate element names during server rendering (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 preserve element keys during server rendering (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 clientOnly async signals now resume on pages without other serialized state (by [@wmertens](https://github.com/wmertens) in [#8807](https://github.com/QwikDev/qwik/pull/8807))

- 🐞🩹 clientOnly option on useComputed$ now skips SSR computation (by [@wmertens](https://github.com/wmertens) in [#8807](https://github.com/QwikDev/qwik/pull/8807))

- 🐞🩹 dedupe the ssr already-streamed-chore dev warning to once per host (by [@maiieul](https://github.com/maiieul) in [#8808](https://github.com/QwikDev/qwik/pull/8808))

- 🐞🩹 the built-in dev-time eslint linter now targets es2022 (by [@maiieul](https://github.com/maiieul) in [#8810](https://github.com/QwikDev/qwik/pull/8810))

- Dev-mode QRL segments now resolve even when their parent module was never loaded in the requesting Vite server (e.g. Vitest browser mode or SSR rendered in a separate server). The dev server transforms the parent on demand instead of erroring with "module does not exist in the build graph". (by [@maiieul](https://github.com/maiieul) in [#8816](https://github.com/QwikDev/qwik/pull/8816))

- Fix SSR in-order streaming not flushing before awaiting a component-body promise. (by [@AmariahAK](https://github.com/AmariahAK) in [#8820](https://github.com/QwikDev/qwik/pull/8820))

- 🐞🩹 release pending store state after failed deserialization (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 duplicate projected element children when a component throws a promise on first render (by [@maiieul](https://github.com/maiieul) in [#8715](https://github.com/QwikDev/qwik/pull/8715))

- 🐞🩹 resume multiple SSR containers on the same page (by [@maiieul](https://github.com/maiieul) in [#8799](https://github.com/QwikDev/qwik/pull/8799))

- 🐞🩹 validate serialized object data before restoration (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 reject malformed byte arrays before allocating deserialized data (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 filter callable properties while restoring errors (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 preserve slot names during server rendering (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 resuming component props when statePrewarm option is enabled (by [@Varixo](https://github.com/Varixo) in [#8784](https://github.com/QwikDev/qwik/pull/8784))

- 🐞🩹 ssg build no longer overwrites the deployed server entry with a broken re-export (by [@wmertens](https://github.com/wmertens) in [#8806](https://github.com/QwikDev/qwik/pull/8806))

- 🐞🩹 reject invalid serialized Promise dependencies (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 reduce component rerender when props are the same (by [@Varixo](https://github.com/Varixo) in [#8735](https://github.com/QwikDev/qwik/pull/8735))

- 🐞🩹 surface a failed container resume — report it and unblock `whenContainerDataReady` waiters — instead of swallowing the error into a silent hang. (by [@maiieul](https://github.com/maiieul) in [#8772](https://github.com/QwikDev/qwik/pull/8772))

- 🐞🩹 surface a failed vnode-data resume — report it and unblock the `whenVNodeDataReady` waiters — instead of swallowing the error into a silent hang. (by [@maiieul](https://github.com/maiieul) in [#8773](https://github.com/QwikDev/qwik/pull/8773))

- 🐞🩹 prevent large updates that span multiple frames from restarting incorrectly and missing pending UI changes (by [@Varixo](https://github.com/Varixo) in [#8743](https://github.com/QwikDev/qwik/pull/8743))

## 2.0.0-beta.37

### Minor Changes

- ✨ reject server-only modules from client builds (by [@Varixo](https://github.com/Varixo) in [#8605](https://github.com/QwikDev/qwik/pull/8605))

### Patch Changes

- 🐞🩹 prevent streamed event handlers from resuming before container state is ready (by [@Varixo](https://github.com/Varixo) in [#8689](https://github.com/QwikDev/qwik/pull/8689))

- 🐞🩹 When a component$ wasn't loaded yet, it would use stale props by the time it resolved and executed. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

- 🐞🩹 make repeated HMR JSX remove and restore updates reload QRLs before rerendering (by [@thejackshelton-kunaico](https://github.com/thejackshelton-kunaico) in [#8695](https://github.com/QwikDev/qwik/pull/8695))

## 2.0.0-beta.36

### Minor Changes

- ✨ make `usePreventNavigate$` and `request.rewrite()` stable by removing their experimental feature flags. (by [@Varixo](https://github.com/Varixo) in [#8631](https://github.com/QwikDev/qwik/pull/8631))

### Patch Changes

- ✨ add experimental out-of-order Suspense streaming (by [@Varixo](https://github.com/Varixo) in [#8611](https://github.com/QwikDev/qwik/pull/8611))

- 🐞🩹 prevent Qwik Vite virtual JSX modules from emitting sourcemaps that point to missing files. (by [@Varixo](https://github.com/Varixo) in [#8629](https://github.com/QwikDev/qwik/pull/8629))

- 🐞🩹 release paused cursors that are abandoned before they resume (by [@Varixo](https://github.com/Varixo) in [#8670](https://github.com/QwikDev/qwik/pull/8670))

- 🐞🩹 correctly handle interactivty during html streaming (by [@Varixo](https://github.com/Varixo) in [#8581](https://github.com/QwikDev/qwik/pull/8581))

- 🐞🩹 expose `getClientManifest` from the `@qwik.dev/core` root package types. (by [@Varixo](https://github.com/Varixo) in [#8630](https://github.com/QwikDev/qwik/pull/8630))

- 🐞🩹 inline components projected into a slot now resolve context from the component they are projected into, fixing the MDX provider pattern (`useMDXComponents`). (by [@maiieul](https://github.com/maiieul) in [#8684](https://github.com/QwikDev/qwik/pull/8684))

- 🐞🩹 stale DOM remaining after replacing content during a pending async render (by [@wmertens](https://github.com/wmertens) in [#8649](https://github.com/QwikDev/qwik/pull/8649))

- 🐞🩹 `render()` no longer waits for `useVisibleTask$` to complete. Visible tasks are post-flush side effects and run independently. (by [@maiieul](https://github.com/maiieul) in [#8622](https://github.com/QwikDev/qwik/pull/8622))

- 🐞🩹 we removed the vite preload helper from the built bundles. This reduces total bundle size of all bundles by about 3%. (by [@maiieul](https://github.com/maiieul) in [#8617](https://github.com/QwikDev/qwik/pull/8617))

- 🐞🩹 escape URI-reserved vnode directive chars in serialized keys (by [@Varixo](https://github.com/Varixo) in [#8626](https://github.com/QwikDev/qwik/pull/8626))

- fix(core): SSR no longer crashes with `Code(Q12): SsrError(tag)` when `<head>`/`<body>` are projected through a headless component (e.g. a Provider that renders only `<Slot/>`). (by [@maiieul](https://github.com/maiieul) in [#8668](https://github.com/QwikDev/qwik/pull/8668))

- 🐞🩹 don't HTML-escape SSR tag nesting errors so they're readable when logged (by [@maiieul](https://github.com/maiieul) in [#8667](https://github.com/QwikDev/qwik/pull/8667))

- 🐞🩹 event handlers in out-of-order Suspense content so they resume correctly after streamed state patches (by [@Varixo](https://github.com/Varixo) in [#8685](https://github.com/QwikDev/qwik/pull/8685))

- 🐞🩹 ssr `q:template` projection handling so hidden slotted content can be restored correctly after component rerenders. (by [@Varixo](https://github.com/Varixo) in [#8661](https://github.com/QwikDev/qwik/pull/8661))

- Updated dependencies [[`d124a92`](https://github.com/QwikDev/qwik/commit/d124a9207c45d1ce6cdb980d07d8ee6118083416)]:
  - @qwik.dev/optimizer@2.1.0-beta.5

## 2.0.0-beta.35

### Minor Changes

- ✨ Add an experimental `<Suspense>` component for showing fallback UI when child content takes longer than expected to render. (by [@Varixo](https://github.com/Varixo) in [#8588](https://github.com/QwikDev/qwik/pull/8588))

  When rendering on the client, `<Suspense>` shows the `fallback` after the configured delay and keeps it visible until the children are ready. During updates, `showStale` can keep the last resolved content visible while the fallback is shown.

  Enable it with `experimental: ['suspense']` in the `qwikVite` plugin.

  On SSR, children render normally for now. The boundary also prepares Suspense for future streaming behavior.

- ✨ add experimental `Reveal` for coordinating `Suspense` boundaries (by [@Varixo](https://github.com/Varixo) in [#8603](https://github.com/QwikDev/qwik/pull/8603))

  `Reveal` lets developers coordinate sibling `Suspense` boundaries with `parallel`, `sequential`, `reverse`, or `together` reveal order. Use `collapsed` to hide pending boundaries that are waiting for their turn instead of showing their fallback.

- ✨ `getClientManifest()` is now the way to get the client build manifest. Importing from `@qwik-client-manifest` is deprecated. (by [@wmertens](https://github.com/wmertens) in [#8352](https://github.com/QwikDev/qwik/pull/8352))

- ✨ add worker$ support running heavy work in Web Workers (by [@Varixo](https://github.com/Varixo) in [#8572](https://github.com/QwikDev/qwik/pull/8572))

### Patch Changes

- fix(cli): defer `build.types` until after `build.lib` finishes so vite's `emptyOutDir` no longer races with tsc and silently wipes the emitted `.d.ts` files. (by [@maiieul](https://github.com/maiieul) in [#8585](https://github.com/QwikDev/qwik/pull/8585))

- fix(core): hide `node:async_hooks` import from non-Qwik bundlers (e.g. cypress E2E) (by [@maiieul](https://github.com/maiieul) in [#8602](https://github.com/QwikDev/qwik/pull/8602))

- 🐞🩹 final core.js output does not include error codes anymore, reducing the core module's size a little bit. (by [@maiieul](https://github.com/maiieul) in [#8612](https://github.com/QwikDev/qwik/pull/8612))

- Migrated DevTools to Qwik, upgraded dependencies, and fixed issues caused by the dependency upgrade. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#8593](https://github.com/QwikDev/qwik/pull/8593))

- 🐞🩹 don't include preloader in dev mode (by [@Varixo](https://github.com/Varixo) in [#8606](https://github.com/QwikDev/qwik/pull/8606))

- 🐞🩹 non-Vite consumers (webpack, etc.) don't blow up at runtime anymore when `import.meta.env` is undefined. (by [@maiieul](https://github.com/maiieul) in [#8610](https://github.com/QwikDev/qwik/pull/8610))

- Updated dependencies [[`a8e3dc0`](https://github.com/QwikDev/qwik/commit/a8e3dc0694954aee6d9348b85a5c6cbb9b05b71d)]:
  - @qwik.dev/optimizer@2.1.0-beta.4

## 2.0.0-beta.34

### Patch Changes

- fix(core): Q3 error "Only primitive and object literals can be serialized" no longer throws for route loaders and actions. (by [@maiieul](https://github.com/maiieul) in [#8592](https://github.com/QwikDev/qwik/pull/8592))

  fix(router): `QwikRouterMockProvider`'s `loaders` mocks stopped working due to a V2 refactor. They now properly mimick V2's implementation and work as expected.

## 2.0.0-beta.33

### Major Changes

- We removed the following `renderToStream` APIs: (by [@maiieul](https://github.com/maiieul) in [#8518](https://github.com/QwikDev/qwik/pull/8518))
  - `preloads.ssrPreloadProbability` and `preloads.preloadProbability` APIs because the number of simultaneous idle preloads should be easy to determine for the developer.
  - `preloads.debug` API because it hasn't really proved useful after a full year of modulepreloads.
  - the deprecated Service Worker `prefetchStrategy` API.

### Patch Changes

- fix(vite): resolve relative SSR/client input paths to absolute before passing to rollup, preventing "[vite-plugin-qwik] Qwik input "src/entry.preview.tsx" not found" errors. (by [@maiieul](https://github.com/maiieul) in [#8573](https://github.com/QwikDev/qwik/pull/8573))

- 🐞🩹 Node SSR streaming to honor downstream backpressure (by [@Varixo](https://github.com/Varixo) in [#8557](https://github.com/QwikDev/qwik/pull/8557))

- 🐞🩹 Qwik vite plugin's auto-detection of Qwik library dependencies now walks up the directory tree from Vite's `root` and unions deps from every `package.json` it finds. Previously it only read the `package.json` at `root`, which meant monorepo setups with the Vite root pointing at a sub-project (e.g. an Nx lib) missed Qwik libraries declared at the workspace root. Those libraries then fell through to Vite's pre-bundling, leaving raw `$()` calls in the bundled output and producing the runtime error "Optimizer should replace all usages of $()". (by [@maiieul](https://github.com/maiieul) in [#8586](https://github.com/QwikDev/qwik/pull/8586))

- Updated dependencies [[`581a96e`](https://github.com/QwikDev/qwik/commit/581a96e6d74eef7a1dc47b145ae42dbb68531dcb)]:
  - @qwik.dev/optimizer@2.1.0-beta.3

## 2.0.0-beta.32

### Major Changes

- BREAKING (beta only): the `interval` option of `useAsync$` has been renamed to `expires`, and a new `poll` option has been added to control whether the async function should be automatically re-run when it expires. (by [@wmertens](https://github.com/wmertens) in [#8552](https://github.com/QwikDev/qwik/pull/8552))

### Minor Changes

- ✨ Qwik now supports `passive:eventname` markers for JSX event handlers. Use them with matching `on*$/document:on*$/window:on*$` listeners when you want passive browser listeners for events like `touchstart`, `touchmove`, or `scroll`. (by [@Varixo](https://github.com/Varixo) in [#8523](https://github.com/QwikDev/qwik/pull/8523))

- ✨ add `Temporal` serialization support (by [@FloezeTv](https://github.com/FloezeTv) in [#8495](https://github.com/QwikDev/qwik/pull/8495))

- ✨ The optimizer now supports inline `@qwik-disable-next-line` hints, allowing you to suppress specific diagnostics for the next line when needed, such as `preventdefault-passive-check`. (by [@Varixo](https://github.com/Varixo) in [#8523](https://github.com/QwikDev/qwik/pull/8523))

- ✨ Qwik now supports `capture:eventname` markers for JSX event handlers. Use them when you want run event in capture phase (by [@Varixo](https://github.com/Varixo) in [#8525](https://github.com/QwikDev/qwik/pull/8525))

### Patch Changes

- Add `allowStale` option to AsyncSignal and routeLoader$. When `false`, invalidation clears the (by [@wmertens](https://github.com/wmertens) in [#8537](https://github.com/QwikDev/qwik/pull/8537))
  previous value so reads suspend instead of returning stale data.

- 🐞🩹 run `preventdefault:*`, `stoppropagation:*`, and `sync$` event work synchronously in the loader for all nested events (by [@Varixo](https://github.com/Varixo) in [#8540](https://github.com/QwikDev/qwik/pull/8540))

- 🐞🩹 preserve browser event execution order for async lazy-loaded handlers (by [@Varixo](https://github.com/Varixo) in [#8540](https://github.com/QwikDev/qwik/pull/8540))

- Updated dependencies [[`06d82e0`](https://github.com/QwikDev/qwik/commit/06d82e0d657f56e4d767bbcc0aab3dacf9be50ba), [`06d82e0`](https://github.com/QwikDev/qwik/commit/06d82e0d657f56e4d767bbcc0aab3dacf9be50ba)]:
  - @qwik.dev/optimizer@2.1.0-beta.2

## 2.0.0-beta.31

### Minor Changes

- ✨ `useAsync` now accepts a negative interval to invalidate the cache without recalculating, for lazy cache invalidation. (by [@wmertens](https://github.com/wmertens) in [#8503](https://github.com/QwikDev/qwik/pull/8503))

- ✨ `asyncSignal.invalidate(info: unknown)` allows passing `info` to the calculation function. This can for example be used to request cache busting while reloading. (by [@wmertens](https://github.com/wmertens) in [#8503](https://github.com/QwikDev/qwik/pull/8503))

### Patch Changes

- fix(vite): skip qwikloader emitFile in serve mode (by [@SchahinRohani](https://github.com/SchahinRohani) in [#8512](https://github.com/QwikDev/qwik/pull/8512))

- 🐞🩹 crash when inserting dom nodes near an errored-host (by [@Varixo](https://github.com/Varixo) in [#8494](https://github.com/QwikDev/qwik/pull/8494))

- 🐞🩹 improve preloader scheduling so large preload batches yield more reliably in the browser (by [@Varixo](https://github.com/Varixo) in [#8510](https://github.com/QwikDev/qwik/pull/8510))

- The issue is caused by cli.mjs eagerly loading migrate-v2 code at startup. That migration path has top-level imports of ts-morph, ignore, and semver, so even normal CLI usage in third-party apps can fail with ERR_MODULE_NOT_FOUND when those migrate-only dependencies are not installed. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#8507](https://github.com/QwikDev/qwik/pull/8507))

- Updated dependencies [[`152e65b`](https://github.com/QwikDev/qwik/commit/152e65b5e5de81b6f3f09516c8b893c6e92e4959)]:
  - @qwik.dev/optimizer@2.0.1-beta.1

## 2.0.0-beta.30

### Major Changes

- BREAKING: `useTask()` and `useVisibleTask()` now await their cleanup functions before running the next invocation. If this is not what you want, do not return the cleanup `Promise` (and handle errors). (by [@wmertens](https://github.com/wmertens) in [#8481](https://github.com/QwikDev/qwik/pull/8481))

### Minor Changes

- ✨ introduce Each component for fast list operations (by [@Varixo](https://github.com/Varixo) in [#8434](https://github.com/QwikDev/qwik/pull/8434))

### Patch Changes

- 🐞🩹 prevent auto-exports for variables shadowed inside catch/do-while/switch/labeled blocks (by [@Varixo](https://github.com/Varixo) in [#8458](https://github.com/QwikDev/qwik/pull/8458))

- 🐞🩹 imported css passed to useStyles$ is now deduplicated (by [@wmertens](https://github.com/wmertens) in [#8436](https://github.com/QwikDev/qwik/pull/8436))

- fix(core): useSerializer$ now can handle thrown Promises while initializing. (by [@wmertens](https://github.com/wmertens) in [#8473](https://github.com/QwikDev/qwik/pull/8473))

- Split the optimizer bindings into the new `@qwik.dev/optimizer` package. (by [@wmertens](https://github.com/wmertens) in [#8469](https://github.com/QwikDev/qwik/pull/8469))
  `@qwik.dev/core/optimizer` now re-exports the optimizer runtime from that package while keeping
  the Vite plugin bundled in core.

- 🐞🩹 exported variables passed to $ functions are no longer incorrectly inlined into segments (by [@Varixo](https://github.com/Varixo) in [#8458](https://github.com/QwikDev/qwik/pull/8458))

- 🐞🩹 sibling node duplication when toggling elements with dangerouslySetInnerHTML (by [@Varixo](https://github.com/Varixo) in [#8461](https://github.com/QwikDev/qwik/pull/8461))

- Updated dependencies [[`4e54bce`](https://github.com/QwikDev/qwik/commit/4e54bce4d8aa59ecbceb768f06479a4aefb41d9e)]:
  - @qwik.dev/optimizer@2.0.1-beta.0

## 2.0.0-beta.29

## 2.0.0-beta.28

### Minor Changes

- ✨ the Vite environment API is now better supported. This means that you can build multiple environments simultaneously without Qwik having a problem, with `vite build --app`. (by [@wmertens](https://github.com/wmertens) in [#6903](https://github.com/QwikDev/qwik/pull/6903))

  However, Qwik Router adapters still require running `build.server` separately for now because they use a different vite configuration file.

  The minimum supported version of Vite is now 6.0.0.

- ✨ Hot Module Replacement (HMR) support. You now get instant updates in the browser when you change your source code, without losing state. This happens without forcing a resume at load, so everything is fast. (by [@wmertens](https://github.com/wmertens) in [#8421](https://github.com/QwikDev/qwik/pull/8421))
  The slight disadvantage is that all components now send their state during development (because now they can always rerender on the client). You can disable HMR and fall back to full page reloads by setting `{devTools: {hmr: false}}` in the `qwikVite()` plugin configuration.

## 2.0.0-beta.27

### Minor Changes

- ✨ The optimizer now hoists QRLs without captures to the module scope. This means that only one instance of the QRL will be created. (by [@wmertens](https://github.com/wmertens) in [#8388](https://github.com/QwikDev/qwik/pull/8388))

- ✨ The optimizer will now extract captures from QRL event handlers and move them to their string tag. This allows moving the QRL to the module scope, giving better performance. (by [@wmertens](https://github.com/wmertens) in [#8388](https://github.com/QwikDev/qwik/pull/8388))

- ✨ The optimizer can now handle self-references. This means that e.g. an `AsyncSignal` can write to itself. (by [@wmertens](https://github.com/wmertens) in [#8388](https://github.com/QwikDev/qwik/pull/8388))

## 2.0.0-beta.26

### Patch Changes

- 🐞🩹 slotted text should not disappear when conditional content before `<Slot />` is toggled off (by [@Varixo](https://github.com/Varixo) in [#8396](https://github.com/QwikDev/qwik/pull/8396))

- 🐞🩹 ignore event calls for already removed elements (by [@Varixo](https://github.com/Varixo) in [#8396](https://github.com/QwikDev/qwik/pull/8396))

- 🐞🩹 crashing or hanging browser while handling projections changes (by [@Varixo](https://github.com/Varixo) in [#8396](https://github.com/QwikDev/qwik/pull/8396))

- 🐞🩹 component should not rerender with constant null or undefined key (by [@Varixo](https://github.com/Varixo) in [#8396](https://github.com/QwikDev/qwik/pull/8396))

## 2.0.0-beta.25

### Minor Changes

- ✨ serialized state should be up to 30% smaller (by [@Varixo](https://github.com/Varixo) in [#8375](https://github.com/QwikDev/qwik/pull/8375))

### Patch Changes

- 🐞🩹 event calls for disconnected elements should be ignored (by [@Varixo](https://github.com/Varixo) in [#8383](https://github.com/QwikDev/qwik/pull/8383))

- 🐞🩹 block scoped variables in a loop should be correctly captured by qrls (by [@Varixo](https://github.com/Varixo) in [#8382](https://github.com/QwikDev/qwik/pull/8382))

- 🐞🩹 resuming vnodes with non-qwik element in the middle (by [@Varixo](https://github.com/Varixo) in [#8380](https://github.com/QwikDev/qwik/pull/8380))

- 🐞🩹 bind:value and bind:checked should be correctly converted in some edge cases (by [@Varixo](https://github.com/Varixo) in [#8384](https://github.com/QwikDev/qwik/pull/8384))

## 2.0.0-beta.24

### Minor Changes

- ✨ Signals now expose `.untrackedValue`, which allows you to read the value without subscribing, and `.trigger()`, which allows you to trigger running subscribers, for example when you changed `.untrackedValue` earlier, or the value mutated but remained the same object. (by [@wmertens](https://github.com/wmertens) in [#6903](https://github.com/QwikDev/qwik/pull/6903))

- ✨ `useAsync$` `clientOnly` option, to load a value on document-idle on the client (by [@wmertens](https://github.com/wmertens) in [#8348](https://github.com/QwikDev/qwik/pull/8348))

### Patch Changes

- perf: less style recalculations on resume (by [@Varixo](https://github.com/Varixo) in [#8366](https://github.com/QwikDev/qwik/pull/8366))

- 🐞🩹 array of undefineds as event handler (by [@Varixo](https://github.com/Varixo) in [#8363](https://github.com/QwikDev/qwik/pull/8363))

- 🐞🩹 inline components now correctly subscribe to signals (by [@Varixo](https://github.com/Varixo) in [#8365](https://github.com/QwikDev/qwik/pull/8365))

- 🐞🩹 descending dirty children for deleted parent (by [@Varixo](https://github.com/Varixo) in [#8358](https://github.com/QwikDev/qwik/pull/8358))

- 🐞🩹 diffing empty texts with element or virtual was sometimes incorrect (by [@Varixo](https://github.com/Varixo) in [#8367](https://github.com/QwikDev/qwik/pull/8367))

- 🐞🩹 serializing falsy event handlers (by [@Varixo](https://github.com/Varixo) in [#8361](https://github.com/QwikDev/qwik/pull/8361))

- 🐞🩹 handling qrl captures in a loop (by [@Varixo](https://github.com/Varixo) in [#8355](https://github.com/QwikDev/qwik/pull/8355))

## 2.0.0-beta.23

## 2.0.0-beta.22

### Major Changes

- BREAKING: the `.promise()` method on `useAsync$` now returns a `Promise<void>` instead of `Promise<T>`, to avoid having to put `.catch()` on every call and to promote using the reactive `result.value` and `result.error` properties for handling async results and errors. (by [@wmertens](https://github.com/wmertens) in [#8301](https://github.com/QwikDev/qwik/pull/8301))

### Minor Changes

- ✨ Big `useAsync$()` changes, now it's a one-stop shop for implementing async data fetching, streaming, auto-updating values, and background calculations. It has a writable result, better error handling, optional initial value, eager cleanup, polling, concurrency control, and abort support. (by [@wmertens](https://github.com/wmertens) in [#8301](https://github.com/QwikDev/qwik/pull/8301))
  - ✨ `useAsync$()` now has `interval`, which re-runs the compute function on intervals. You can change signal.interval to enable/disable it, and if you set it during SSR it will automatically resume to do the polling.
    This way, you can auto-update data on the client without needing to set up timers or events. For example, you can show a "time ago" string that updates every minute, or you can poll an API for updates, and change the poll interval when the window goes idle.
  - ✨ `useAsync$()` now has a `concurrency` option, which limits the number of concurrent executions of the compute function. If a new execution is triggered while the limit is reached, it will wait for the previous ones to finish before starting. This is useful for preventing overload when the compute function is expensive or when it involves network requests. The default value is 1, which means that a new execution will wait for the previous one to finish before starting. Setting it to 0 allows unlimited concurrent executions.
    In-flight invocations will update the signal value only if they complete before a newer invocation completes. For example, if you have a search input that triggers a new `useAsync$` execution on every keystroke, results will show in the correct order.
  - ✨ `useAsync$()` now has an `abort()` method, which aborts the current computation and runs cleanups if needed. This allows you to cancel long-running tasks when they are no longer needed, such as when a component unmounts or when a new computation starts. The compute function needs to use the `abortSignal` provided to handle aborts gracefully.
    When a new computation starts, the previous computation will be aborted via the abortSignal. This allows you to prevent unnecessary work and ensure that only the latest computation is active. For example, if you have a search input that triggers a new `useAsync$` execution on every keystroke, the previous search will be aborted when a new one starts, ensuring that only the latest search is performed.
  - the default serialization strategy for `useAsync$` is now 'always' instead of 'never', because it is likely to be expensive to get.

- DEPRECATION: `useResource$` and `<Resource />` are now deprecated. `useAsync$` is more efficient, more flexible, and easier to use. Use `concurrency: 0` to have the same behavior as `useResource$`. (by [@wmertens](https://github.com/wmertens) in [#8301](https://github.com/QwikDev/qwik/pull/8301))

## 2.0.0-beta.21

### Major Changes

- BREAKING (if you used previous betas): `useAsyncComputed$` is renamed to `useAsync$`. This reflects the many uses for it, not just computing. (by [@wmertens](https://github.com/wmertens) in [#8297](https://github.com/QwikDev/qwik/pull/8297))

## 2.0.0-beta.20

### Major Changes

- 🐞🩹 `runQrl is not a function` is not a problem any more thanks to a thorough refactor of QRL handling. (by [@wmertens](https://github.com/wmertens) and [@Varixo](https://github.com/Varixo) in [#8227](https://github.com/QwikDev/qwik/pull/8227))

- BREAKING: qwikloader now expects a different syntax for QRLs. You cannot use the v2 qwikloader with v1 containers.
- BREAKING: If you rerender a component with `qidle` or `qinit` handlers, those will run again. Previously they would only run when they were present while the page was first loaded. (by [@wmertens](https://github.com/wmertens) in [#8292](https://github.com/QwikDev/qwik/pull/8292))

- BREAKING: qwikloader no longer support v1 containers. If you want to use v1 containers, you must add the v1 qwikloader on the page as well.

- BREAKING: event handlers attributes used to be converted to `on:kebab-eventname` and `on-window:kebab-eventname`, and now they are converted to `q-e:kebab-event-name` and `q-w:kebab-event-name`. This simplifies the parsing and avoids qwikloader v1 trying to handle these events. These are undocumented internal names only, so this should not affect you.

- BREAKING: QRLs used to be separated by newline characters in event handler attributes, and are now separated by `|`. This should not affect you.

- 🐞🩹: `preventdefault:event` and `stoppropagation:event` now expect the event name to be in kebab-case. Note that they were already enforcing lowercase names, and DOM events are almost all lowercase, so this just allows working with custom events.

- ✨: Qwikloader now supports containers added at runtime: It will run `qinit`, `qidle` and `qvisible` events as appropriate.

### Patch Changes

- 🐞🩹 build path for html files in ssg (by [@Varixo](https://github.com/Varixo) in [#8289](https://github.com/QwikDev/qwik/pull/8289))

## 2.0.0-beta.19

### Patch Changes

- 🐞🩹 over-cleaning store subscriptions (by [@Varixo](https://github.com/Varixo) in [#8286](https://github.com/QwikDev/qwik/pull/8286))

## 2.0.0-beta.18

### Patch Changes

- 🐞🩹 getting flags on undefined (by [@Varixo](https://github.com/Varixo) in [#8280](https://github.com/QwikDev/qwik/pull/8280))

- 🐞🩹 rendering component with async tasks on server (by [@Varixo](https://github.com/Varixo) in [#8262](https://github.com/QwikDev/qwik/pull/8262))

- 🐞🩹 `waitForDrain` now also waits for paused cursors (by [@wmertens](https://github.com/wmertens) in [#8277](https://github.com/QwikDev/qwik/pull/8277))

- 🐞🩹 rendering var prop svg attributes with correct namespaces (by [@Varixo](https://github.com/Varixo) in [#8263](https://github.com/QwikDev/qwik/pull/8263))

- 🐞🩹 multiple event registering (by [@Varixo](https://github.com/Varixo) in [#8228](https://github.com/QwikDev/qwik/pull/8228))

- 🐞🩹 trigger visible task when component returns null or undefined (by [@Varixo](https://github.com/Varixo) in [#8259](https://github.com/QwikDev/qwik/pull/8259))

- 🐞🩹 iteration variable in qrl prop (by [@Varixo](https://github.com/Varixo) in [#8249](https://github.com/QwikDev/qwik/pull/8249))

- 🐞🩹 component's content rerender with slot edge case (by [@Varixo](https://github.com/Varixo) in [#8270](https://github.com/QwikDev/qwik/pull/8270))

- test: nested slotted components should call cleanup inside useTask after calling cleanup on component tree rendered clientside (by [@sashkashishka](https://github.com/sashkashishka) in [#8238](https://github.com/QwikDev/qwik/pull/8238))

- 🐞🩹 we now prevent merging useVisibleTask$ and useComputed$ code together with other segments to prevent overpreloading when their entry contains a lot of transitive imports. (by [@maiieul](https://github.com/maiieul) in [#8274](https://github.com/QwikDev/qwik/pull/8274))

- 🐞🩹 merging onInput$ and bind handlers (by [@Varixo](https://github.com/Varixo) in [#8240](https://github.com/QwikDev/qwik/pull/8240))

- 🐞🩹 rendering arrays without keys (by [@Varixo](https://github.com/Varixo) in [#8267](https://github.com/QwikDev/qwik/pull/8267))

- 🐞🩹 computed signal memory leak when reusing effect subscriber in loop (by [@Varixo](https://github.com/Varixo) in [#8254](https://github.com/QwikDev/qwik/pull/8254))

- 🐞🩹 finding context in unclaimed projections (by [@Varixo](https://github.com/Varixo) in [#8258](https://github.com/QwikDev/qwik/pull/8258))

- 🐞🩹 after resuming, visible tasks only run when actually visible, not just when a task needs running. During CSR the behavior remains unchanged, they run immediately. (by [@wmertens](https://github.com/wmertens) in [#8276](https://github.com/QwikDev/qwik/pull/8276))

## 2.0.0-beta.17

### Minor Changes

- ✨ cursor based chore scheduling (by [@Varixo](https://github.com/Varixo) in [#8181](https://github.com/QwikDev/qwik/pull/8181)), for CSR.

### Patch Changes

- 🐞🩹 apply journal in correct order for some edge cases (by [@Varixo](https://github.com/Varixo) in [#8218](https://github.com/QwikDev/qwik/pull/8218))

- 🐞🩹 correct escaping separator characters in attributes (by [@Varixo](https://github.com/Varixo) in [#8216](https://github.com/QwikDev/qwik/pull/8216))

- 🐞🩹 reduce memory allocation for cursors (by [@Varixo](https://github.com/Varixo) in [#8212](https://github.com/QwikDev/qwik/pull/8212))

## 2.0.0-beta.16

### Patch Changes

- ✨ Introduced the QRLInternal type (by [@JerryWu1234](https://github.com/JerryWu1234) in [#8193](https://github.com/QwikDev/qwik/pull/8193))

## 2.0.0-beta.15

### Minor Changes

- 🐞🩹 don't trigger document and window events for normal events (by [@Varixo](https://github.com/Varixo) in [#8170](https://github.com/QwikDev/qwik/pull/8170))

- ✨ make props more reactive for var props (by [@Varixo](https://github.com/Varixo) in [#8156](https://github.com/QwikDev/qwik/pull/8156))

### Patch Changes

- 🐞🩹 defer setting scoped style until jsx is resolved (by [@Varixo](https://github.com/Varixo) in [#8161](https://github.com/QwikDev/qwik/pull/8161))

- 🐞🩹 serialize correctly null or undefined value for signals (by [@Varixo](https://github.com/Varixo) in [#8160](https://github.com/QwikDev/qwik/pull/8160))

- 🐞🩹 removing children from var props (by [@Varixo](https://github.com/Varixo) in [#8188](https://github.com/QwikDev/qwik/pull/8188))

- 🐞🩹 correct running chores handling edge case (by [@Varixo](https://github.com/Varixo) in [#8167](https://github.com/QwikDev/qwik/pull/8167))

- 🐞🩹 finding projections after client partial rerender (by [@Varixo](https://github.com/Varixo) in [#8185](https://github.com/QwikDev/qwik/pull/8185))

- 🐞🩹 setting undefined as input value (by [@Varixo](https://github.com/Varixo) in [#8157](https://github.com/QwikDev/qwik/pull/8157))

## 2.0.0-beta.14

### Major Changes

- BREAKING: the CJS/UMD builds have been removed; ESM is well-supported everywhere and allows better optimizations. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#8103](https://github.com/QwikDev/qwik/pull/8103))

### Minor Changes

- ✨ `useAsync$`: rename .resolve() to .promise() (by [@Varixo](https://github.com/Varixo) in [#8126](https://github.com/QwikDev/qwik/pull/8126))

- ✨ introduce deferUpdates option for useTask$ (by [@Varixo](https://github.com/Varixo) in [#8107](https://github.com/QwikDev/qwik/pull/8107))

- ✨ support promises in attributes (by [@Varixo](https://github.com/Varixo) in [#8117](https://github.com/QwikDev/qwik/pull/8117))

- ✨ change behavior of useAsync$ to throw only once (by [@Varixo](https://github.com/Varixo) in [#8126](https://github.com/QwikDev/qwik/pull/8126))

### Patch Changes

- 🐞🩹 Qwik vite plugin respects outDir change (by [@gnemanja](https://github.com/gnemanja) in [#8127](https://github.com/QwikDev/qwik/pull/8127))

- 🐞🩹 serializing reused qrl (by [@Varixo](https://github.com/Varixo) in [#8131](https://github.com/QwikDev/qwik/pull/8131))

- 🐞🩹 allow to modify inline component's children component props (by [@Varixo](https://github.com/Varixo) in [#8141](https://github.com/QwikDev/qwik/pull/8141))

- 🐞🩹 The types for the JSX event handlers are more precise about their scope (e.g. no `document:OnQVisible$` or `onQIdle$`). (by [@wmertens](https://github.com/wmertens) in [#8134](https://github.com/QwikDev/qwik/pull/8134))

## 2.0.0-beta.13

### Minor Changes

- ✨ add resolve method for async computed (by [@Varixo](https://github.com/Varixo) in [#7881](https://github.com/QwikDev/qwik/pull/7881))

### Patch Changes

- 🐞🩹 checking if object is serializable in dev mode (by [@Varixo](https://github.com/Varixo) in [#8106](https://github.com/QwikDev/qwik/pull/8106))

- 🐞🩹 don't emit script before qwik style element (by [@Varixo](https://github.com/Varixo) in [#8124](https://github.com/QwikDev/qwik/pull/8124))

- 🐞🩹 ensure DOM is updated during long running tasks (by [@Varixo](https://github.com/Varixo) in [#8087](https://github.com/QwikDev/qwik/pull/8087))

- 🐞🩹 useId should genereate different id for ssr (by [@Varixo](https://github.com/Varixo) in [#8094](https://github.com/QwikDev/qwik/pull/8094))

## 2.0.0-beta.12

### Major Changes

- BREAKING: (slightly) `-` handling in JSX event handlers has slightly changed. Now, if an event name starts with `-`, the rest of the name will be kept as-is, preserving casing. Otherwise, the event name is made lowercase. Any `-` characters in the middle of the name are preserved as-is. Previously, `-` were considered to mark the next letter as uppercase. (by [@wmertens](https://github.com/wmertens) in [#8060](https://github.com/QwikDev/qwik/pull/8060))
  For example, `onCustomEvent$` will match `customevent`, `on-CustomEvent$` will match `CustomEvent`, and `onCustom-Event$` will match `custom-event`. Before, that last one would match `customEvent` instead.

- BREAKING: When using the `base` setting in Vite, the client build will no longer be placed under that base path. Instead, the output directory is always `dist/` by default. If you need to change the output directory, use the `build.outDir` setting in Vite or the `outDir` option in the `qwikVite` plugin under `client` or `ssr`. (by [@wmertens](https://github.com/wmertens) in [#8064](https://github.com/QwikDev/qwik/pull/8064))

### Minor Changes

- ✨ `qwikVite` now accepts `ssr.manifestInputPath` for when the `q-manifest.json` file from the client build is at an unexpected location. (by [@wmertens](https://github.com/wmertens) in [#8064](https://github.com/QwikDev/qwik/pull/8064))

- ✨ `bind:checked` and `bind:value` now also work through spread props, and they result in less code. (by [@wmertens](https://github.com/wmertens) in [#7321](https://github.com/QwikDev/qwik/pull/7321))

### Patch Changes

- ✨ All vite.config.mts files got renamed to vite.config.ts files, because all starters are marked as ESM projects (by [@wmertens](https://github.com/wmertens) in [#8084](https://github.com/QwikDev/qwik/pull/8084))

- 🐞🩹 backpatches ignore unknown nodes (by [@thejackshelton](https://github.com/thejackshelton) in [#8076](https://github.com/QwikDev/qwik/pull/8076))

- 🐞🩹 blocking slot parent and parent order (by [@Varixo](https://github.com/Varixo) in [#8070](https://github.com/QwikDev/qwik/pull/8070))

- ✨ withLocale() uses AsyncLocalStorage for server-side requests when available. This allows async operations to retain the correct locale context. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7826](https://github.com/QwikDev/qwik/pull/7826))

- 🐞🩹 core now throws an error when a qwik lib package is not added to ssr.noExternal (by [@maiieul](https://github.com/maiieul) in [#8062](https://github.com/QwikDev/qwik/pull/8062))

- 🐞🩹 adding and removing attributes on vnodes (by [@Varixo](https://github.com/Varixo) in [#8030](https://github.com/QwikDev/qwik/pull/8030))

- 🐞🩹 reblocking chores in scheduler (by [@Varixo](https://github.com/Varixo) in [#8077](https://github.com/QwikDev/qwik/pull/8077))

- 🐞🩹 memory leak for reactive attributes (by [@Varixo](https://github.com/Varixo) in [#7997](https://github.com/QwikDev/qwik/pull/7997))

- 🐞🩹 scheduling previously blocked chore (by [@Varixo](https://github.com/Varixo) in [#8028](https://github.com/QwikDev/qwik/pull/8028))

## 2.0.0-beta.11

### Patch Changes

- 🐞🩹 Better configuration of Vite's optimizeDeps, preventing false duplication warnings, and verifying that Qwik dependencies are not in optimizeDeps. (by [@wmertens](https://github.com/wmertens) in [#7998](https://github.com/QwikDev/qwik/pull/7998))

- 🐞🩹 resuming app with non-qwik elements inside (by [@Varixo](https://github.com/Varixo) in [#7991](https://github.com/QwikDev/qwik/pull/7991))

- 🐞🩹 During deserialization, stores now correctly handle cyclic references to themselves (by [@wmertens](https://github.com/wmertens) in [#7998](https://github.com/QwikDev/qwik/pull/7998))

## 2.0.0-beta.10

### Minor Changes

- ✨ split Qwik Core and Router dev experience. Core now only adjusts the html using the Vite hook for it, so it can work in any environment or client-only. You can make a Qwik application client-only by running `qwik add csr` now. (by [@wmertens](https://github.com/wmertens) in [#7890](https://github.com/QwikDev/qwik/pull/7890))
- ✨ Qwik Route now runs dev mode using the node middleware, which is the same as production, and can now hot-reload when routes are added. It does this by transforming the response while it streams to add the dev scripts. This opens the door for Vite Environment support.
- ✨ `qwikVite()` SSR builds now reads the manifest from the client build whenever possible. You can still pass in the manifest yourself if needed.
- 🐞🩹 Qwik Router's Vite plugin no longer imports Qwik Core, a cause of duplicate imports in dev and preview mode.
- 🐞🩹 Sometimes, SSG hangs after completion. The cause is still unknown, but now there is a workaround by forcing the process to exit after SSG is done.

### Patch Changes

- 🐞🩹 resuming shadow dom container with multiple root children (by [@Varixo](https://github.com/Varixo) in [#7943](https://github.com/QwikDev/qwik/pull/7943))

## 2.0.0-beta.9

### Minor Changes

- ✨ new async scheduler (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

- BREAKING: (slightly) Qwik will no longer scan all modules at build start to detect Qwik modules (which should be bundled into your server code). Instead, a much faster build-time check is done, and Qwik will tell you if you need to update your `ssr.noExternal` settings in your Vite config. (by [@wmertens](https://github.com/wmertens) in [#7784](https://github.com/QwikDev/qwik/pull/7784))

- ✨ expose `loading` and `error` fields of async computed signal (by [@Varixo](https://github.com/Varixo) in [#7876](https://github.com/QwikDev/qwik/pull/7876))

### Patch Changes

- 🐞🩹 ignore diffing for deleted parent (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

- 🐞🩹 convert any destructured props to restProps helper (by [@Varixo](https://github.com/Varixo) in [#7880](https://github.com/QwikDev/qwik/pull/7880))

- 🐞🩹 calling sync qrls should not go through scheduler (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

- ✨ add SSR backpatching (attributes-only) to ensure SSR/CSR parity for signal-driven attributes; limited to attribute updates (not OoO streaming) (by [@thejackshelton](https://github.com/thejackshelton) in [#7900](https://github.com/QwikDev/qwik/pull/7900))

- 🐞🩹 avoid potential name conflicts with rest props (by [@Varixo](https://github.com/Varixo) in [#7880](https://github.com/QwikDev/qwik/pull/7880))

- 🐞🩹 handling spread props on element node (by [@Varixo](https://github.com/Varixo) in [#7929](https://github.com/QwikDev/qwik/pull/7929))

- 🐞🩹 finding parent dom element from projected content (by [@Varixo](https://github.com/Varixo) in [#7886](https://github.com/QwikDev/qwik/pull/7886))

- 🐞🩹 calling document:onQInit qrls (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

- 🐞🩹 finding slot parent during scheduling chores (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

- 🐞🩹 resuming nested container in shadow root (by [@Varixo](https://github.com/Varixo) in [#7937](https://github.com/QwikDev/qwik/pull/7937))

- 🐞🩹 computed signal recomputing and triggering effects (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

## 2.0.0-beta.8

### Patch Changes

- 🐞🩹 handle falsy value as context value (by [@Varixo](https://github.com/Varixo) in [#7814](https://github.com/QwikDev/qwik/pull/7814))

- Add explicit tag nesting rules for <picture> and <button> elements (by [@tzdesign](https://github.com/tzdesign) in [#7798](https://github.com/QwikDev/qwik/pull/7798))

- 🐞🩹 reactivity after spreading props (by [@Varixo](https://github.com/Varixo) in [#7809](https://github.com/QwikDev/qwik/pull/7809))

- 🐞🩹 handle falsy value for dangerouslySetInnerHTML (by [@Varixo](https://github.com/Varixo) in [#7810](https://github.com/QwikDev/qwik/pull/7810))

## 2.0.0-beta.7

## 2.0.0-beta.6

### Minor Changes

- ✨ the QRL segment mapping during Vite dev mode now happens in core and does not require providing a separate `symbolMapper` function any more. (by [@wmertens](https://github.com/wmertens) in [#7748](https://github.com/QwikDev/qwik/pull/7748))

- ✨ Server output chunk files are now under their own build/ subdir, like the client build. This makes it easier to override the chunk filenames. This is possible because the Router metadata files are now an earlier part of the build process. (by [@wmertens](https://github.com/wmertens) in [#7748](https://github.com/QwikDev/qwik/pull/7748))

- 🐞🩹 `qwikVite` has better vite config handling around input files, and no longer writes the q-manifest file to a temp dir. (by [@wmertens](https://github.com/wmertens) in [#7748](https://github.com/QwikDev/qwik/pull/7748))

### Patch Changes

- 🐞🩹 the `srcInput` option to `qwikVite` is deprecated because it's unused. (by [@wmertens](https://github.com/wmertens) in [#7748](https://github.com/QwikDev/qwik/pull/7748))

- 🐞🩹 preserve innerHTML after component rerender (by [@Varixo](https://github.com/Varixo) in [#7740](https://github.com/QwikDev/qwik/pull/7740))

- 🐞🩹 render SVG attributes with correct namespace (by [@Varixo](https://github.com/Varixo) in [#7705](https://github.com/QwikDev/qwik/pull/7705))

- 🐞🩹 using useOn and useVisibleTask$ in component with primitive value only (by [@Varixo](https://github.com/Varixo) in [#7746](https://github.com/QwikDev/qwik/pull/7746))

## 2.0.0-beta.5

### Patch Changes

- 🐞🩹 don't wrap function calls in signal (by [@Varixo](https://github.com/Varixo) in [#7707](https://github.com/QwikDev/qwik/pull/7707))

## 2.0.0-beta.4

### Minor Changes

- ✨ implement new SerializationWeakRef class for values that can be not serialized (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

- ✨ expose option to never or always serialize computed-like signal value (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

### Patch Changes

- 🐞🩹 async computed signal promise rejection (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

- ✨ expose invalidate method for computed-like signals (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

- 🐞🩹 maximum component rerender retries (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

- 🐞🩹 serializer symbol value recalculate without update function (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

- 🐞🩹 async computed correctly handle returning falsy value (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

## 2.0.0-beta.3

### Patch Changes

- 🐞🩹 resuming a component using styles and a text node (by [@Varixo](https://github.com/Varixo) in [#7668](https://github.com/QwikDev/qwik/pull/7668))

- 🐞🩹 reuse the same props instance when props are changing (by [@Varixo](https://github.com/Varixo) in [#7672](https://github.com/QwikDev/qwik/pull/7672))

- 🐞🩹 the @qwik-handlers aren't properly handled in dev mode for library projects (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7608](https://github.com/QwikDev/qwik/pull/7608))

- 🐞🩹 subscribe to signals on computed signal recomputation (by [@Varixo](https://github.com/Varixo) in [#7700](https://github.com/QwikDev/qwik/pull/7700))

- :zap: QRL segments now memoize imports, removing some Promises during render (by [@wmertens](https://github.com/wmertens) in [#7686](https://github.com/QwikDev/qwik/pull/7686))

- 🐞🩹 allow special characters in key attribute (by [@Varixo](https://github.com/Varixo) in [#7677](https://github.com/QwikDev/qwik/pull/7677))

## 2.0.0-beta.2

### Patch Changes

- 🐞🩹 correctly serialize vnode props in production mode (by [@Varixo](https://github.com/Varixo) in [#7666](https://github.com/QwikDev/qwik/pull/7666))

## 2.0.0-beta.1

### Minor Changes

- ✨ new hook - useAsync$ in replacement of useComputed$ with async operations (by [@Varixo](https://github.com/Varixo) in [#7589](https://github.com/QwikDev/qwik/pull/7589))

### Patch Changes

- 🐞🩹 proper empty props diffing (by [@Varixo](https://github.com/Varixo) in [#7633](https://github.com/QwikDev/qwik/pull/7633))

- 🐞🩹 serialize less vnode data (by [@Varixo](https://github.com/Varixo) in [#7636](https://github.com/QwikDev/qwik/pull/7636))

- 🐞🩹 don't wrap static objects with signal (by [@Varixo](https://github.com/Varixo) in [#7637](https://github.com/QwikDev/qwik/pull/7637))

- 🐞🩹 ensure components are only rendered when necessary (by [@Varixo](https://github.com/Varixo) in [#7631](https://github.com/QwikDev/qwik/pull/7631))

- 🐞🩹 skip serialize functions wrapped with the `noSerialize` (by [@Varixo](https://github.com/Varixo) in [#7621](https://github.com/QwikDev/qwik/pull/7621))

- 🐞🩹 reactivity for type-asserted variables in templates (by [@Varixo](https://github.com/Varixo) in [#7619](https://github.com/QwikDev/qwik/pull/7619))

- 🐞🩹 reactivity for logical expressions in templates (by [@Varixo](https://github.com/Varixo) in [#7619](https://github.com/QwikDev/qwik/pull/7619))

- ✨ When an error occurs during SSR due to using the browser APIs, show an explanation. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7571](https://github.com/QwikDev/qwik/pull/7571))

## 2.0.0-alpha.10

### Patch Changes

- 🐞🩹 infinity loop while tracking element ref (by [@Varixo](https://github.com/Varixo) in [#7574](https://github.com/QwikDev/qwik/pull/7574))

- 🐞🩹 add HTMLElementAttrs and SVGProps types to exports (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7510](https://github.com/QwikDev/qwik/pull/7510))

- 🐞🩹 Introduce retry logic for QRL resolution to handle potential promise retries, ensuring robustness in asynchronous operations. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7470](https://github.com/QwikDev/qwik/pull/7470))

- 🐞🩹 signal wrapper should not rerender causing missing child error (by [@Varixo](https://github.com/Varixo) in [#7550](https://github.com/QwikDev/qwik/pull/7550))

- 🐞🩹 inflating text nodes from single shared text node (by [@Varixo](https://github.com/Varixo) in [#7538](https://github.com/QwikDev/qwik/pull/7538))

## 2.0.0-alpha.9

### Minor Changes

- ✨ `useSerializer# @qwik.dev/core, `createSerializer# @qwik.dev/core: Create a Signal holding a custom serializable value. See {@link useSerializer$} for more details. (by [@wmertens](https://github.com/wmertens) in [#7223](https://github.com/QwikDev/qwik/pull/7223))

  `NoSerializeSymbol`: objects that have this symbol will not be serialized.

  `SerializerSymbol`: When defined on an object, this function will get called with the object and is expected to returned a serializable object literal representing this object. Use this to remove data cached data, consolidate things, integrate with other libraries, etc.

### Patch Changes

- 🐞🩹 don't wrap template literals with a function call inside them in a signal (by [@Varixo](https://github.com/Varixo) in [#7390](https://github.com/QwikDev/qwik/pull/7390))

- 🐞🩹 creating error overlay (by [@Varixo](https://github.com/Varixo) in [#7446](https://github.com/QwikDev/qwik/pull/7446))

- 🐞🩹 reexecute component with null key (by [@Varixo](https://github.com/Varixo) in [#7456](https://github.com/QwikDev/qwik/pull/7456))

- 🐞🩹 correctly handle initial resource state (by [@Varixo](https://github.com/Varixo) in [#7469](https://github.com/QwikDev/qwik/pull/7469))

- 🐞🩹 change client side generated ID to start with build base and add convert first character to letter if it is starting from number (by [@Varixo](https://github.com/Varixo) in [#7432](https://github.com/QwikDev/qwik/pull/7432))

- 🐞🩹 custom event names and DOMContentLoaded handling (by [@Varixo](https://github.com/Varixo) in [#7452](https://github.com/QwikDev/qwik/pull/7452))

- 🐞🩹 attribute diffing was not working correctly in some edge cases (by [@Varixo](https://github.com/Varixo) in [#7419](https://github.com/QwikDev/qwik/pull/7419))

- 🐞🩹 rendering markdown file with Qwik component (by [@Varixo](https://github.com/Varixo) in [#7456](https://github.com/QwikDev/qwik/pull/7456))

- 🐞🩹 finding vnodes on interaction (by [@Varixo](https://github.com/Varixo) in [#7410](https://github.com/QwikDev/qwik/pull/7410))

- 🐞🩹 don't execute QRLs for elements marked as deleted (by [@Varixo](https://github.com/Varixo) in [#7448](https://github.com/QwikDev/qwik/pull/7448))

- 🐞🩹 inserting new node edge case (by [@Varixo](https://github.com/Varixo) in [#7446](https://github.com/QwikDev/qwik/pull/7446))

- 🐞🩹 removing text node from shared text node (by [@Varixo](https://github.com/Varixo) in [#7430](https://github.com/QwikDev/qwik/pull/7430))

## 2.0.0-alpha.8

### Patch Changes

- 🐞🩹 don't escape value attribute (by [@Varixo](https://github.com/Varixo) in [#7369](https://github.com/QwikDev/qwik/pull/7369))

- 🐞🩹 prevent infinity loop by inserting the same projection before itself (by [@Varixo](https://github.com/Varixo) in [#7350](https://github.com/QwikDev/qwik/pull/7350))

- 🐞🩹 replace inline component with component$ with the same key (by [@Varixo](https://github.com/Varixo) in [#7365](https://github.com/QwikDev/qwik/pull/7365))

- 🐞🩹 undefined or null as projection child (by [@Varixo](https://github.com/Varixo) in [#7376](https://github.com/QwikDev/qwik/pull/7376))

- 🐞🩹 infinity serialization loop (by [@Varixo](https://github.com/Varixo) in [#7368](https://github.com/QwikDev/qwik/pull/7368))

- 🐞🩹 prevent reusing projection if is marked as deleted (by [@Varixo](https://github.com/Varixo) in [#7350](https://github.com/QwikDev/qwik/pull/7350))

- 🐞🩹 tracking whole store (by [@Varixo](https://github.com/Varixo) in [#7367](https://github.com/QwikDev/qwik/pull/7367))

## 2.0.0-alpha.7

### Patch Changes

- 🐞🩹 rendering attribute value from array of classes from spread props (by [@Varixo](https://github.com/Varixo) in [#7310](https://github.com/QwikDev/qwik/pull/7310))

- 🐞🩹 null or undefined as ref attribute value (by [@Varixo](https://github.com/Varixo) in [#7285](https://github.com/QwikDev/qwik/pull/7285))

- 🐞🩹 QRLs are now scheduled instead of directly executed by qwik-loader, so that they are executed in the right order. (by [@wmertens](https://github.com/wmertens) in [#7269](https://github.com/QwikDev/qwik/pull/7269))

- 🐞🩹 different component rendering with the same key (by [@Varixo](https://github.com/Varixo) in [#7292](https://github.com/QwikDev/qwik/pull/7292))

- 🐞🩹 export SVG type from qwik/core (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7222](https://github.com/QwikDev/qwik/pull/7222))

- 🐞🩹 optimizer is now better at recognizing constProp (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7316](https://github.com/QwikDev/qwik/pull/7316))

- 🐞🩹 create svg nested children with correct namespace (by [@Varixo](https://github.com/Varixo) in [#7323](https://github.com/QwikDev/qwik/pull/7323))

- 🐞🩹 the use hook didn't work when type is Slot. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7250](https://github.com/QwikDev/qwik/pull/7250))

- 🛠 replace the `_hW` export in segments with a shared export `_task` in core. This opens up using QRLs from core. (by [@wmertens](https://github.com/wmertens) in [#7269](https://github.com/QwikDev/qwik/pull/7269))

- ✨ emit "qrender" event after every render (by [@Varixo](https://github.com/Varixo) in [#7327](https://github.com/QwikDev/qwik/pull/7327))

- 🐞🩹 vNode serialization error on server$ (by [@damianpumar](https://github.com/damianpumar) in [#7278](https://github.com/QwikDev/qwik/pull/7278))

- 🐞🩹 don't wrap and serialize functions that are attribute values (by [@Varixo](https://github.com/Varixo) in [#7284](https://github.com/QwikDev/qwik/pull/7284))

- ✨ updated scoped styles prefix to ⚡️ (by [@sreeisalso](https://github.com/sreeisalso) in [#7304](https://github.com/QwikDev/qwik/pull/7304))

  # Scoped styles prefix update

  We've updated the `ComponentStylesPrefixContent` from the star symbol (⭐️) to the lightning bolt symbol (⚡️). This prefix is used internally to generate unique CSS class names for components, helping to prevent style collisions.

  **Potential Compatibility Issue (Rare):**

  While this change is expected to be seamless for the vast majority of users, there's a _very small_ possibility of a conflict if your application _directly relies_ on the star symbol (⭐️) for CSS overriding. Specifically, if you're using CSS selectors that include the _literal_ star character (⭐️) as part of a class name (e.g., `.⭐️ComponentName { ... }`), your styles require need to be changed manually to work as expected after this update.

  ## How to check if you're affected

  **Search your codebase:** Look for any instances where the star symbol (⭐️) is used as part of a CSS class name or selector.

  ## How to fix it if you're affected

  If you find that you are indeed relying on the star symbol (⭐️), you'll need to update your CSS selectors to use the new lightning bolt symbol (⚡️). For example, change `.⭐️ComponentName { ... }` to `.⚡️ComponentName { ... }`.

  ```css
  /* Example of old, potentially problematic CSS */
  .⭐️MyComponent {
    /* ... old styles ... */
  }

  /* Example of updated, correct CSS */
  .⚡️MyComponent {
    /* ... updated styles ... */
  }
  ```

- Expose missing types into `public.d.ts` and fix types uri for internal export inside `package.json` (by [@GrandSchtroumpf](https://github.com/GrandSchtroumpf) in [#7289](https://github.com/QwikDev/qwik/pull/7289))

## 2.0.0-alpha.6

### Patch Changes

- 🐞🩹 component props as var props (by [@Varixo](https://github.com/Varixo) in [#7265](https://github.com/QwikDev/qwik/pull/7265))

- 🐞🩹 input's value is string when passing number (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7182](https://github.com/QwikDev/qwik/pull/7182))

- ✨ log a warning instead of throwing an error for server host mismatch error (by [@Varixo](https://github.com/Varixo) in [#7236](https://github.com/QwikDev/qwik/pull/7236))

- 🐞🩹 retry vnode diffing on promise throw (by [@Varixo](https://github.com/Varixo) in [#7259](https://github.com/QwikDev/qwik/pull/7259))

- 🐞🩹 convert destructured array's props to signal (by [@Varixo](https://github.com/Varixo) in [#7217](https://github.com/QwikDev/qwik/pull/7217))

## 2.0.0-alpha.5

### Patch Changes

- 🐞🩹 Resource without onPending callback (by [@gimonaa](https://github.com/gimonaa) in [#7085](https://github.com/QwikDev/qwik/pull/7085))

- 🐞🩹 updating signal-based props (by [@Varixo](https://github.com/Varixo) in [#7198](https://github.com/QwikDev/qwik/pull/7198))

- 🐞🩹 store effects cleanup (by [@Varixo](https://github.com/Varixo) in [#7228](https://github.com/QwikDev/qwik/pull/7228))

- 🐞🩹 projection siblings serialization (by [@Varixo](https://github.com/Varixo) in [#7228](https://github.com/QwikDev/qwik/pull/7228))

- 🐞🩹 moving existing virtual node during vnode diffing (by [@Varixo](https://github.com/Varixo) in [#7208](https://github.com/QwikDev/qwik/pull/7208))

- 🐞🩹 convert destructured string prop to props variable (by [@Varixo](https://github.com/Varixo) in [#7191](https://github.com/QwikDev/qwik/pull/7191))

- 🐞🩹 finding context parent and sorting projections in the scheduler (by [@Varixo](https://github.com/Varixo) in [#7204](https://github.com/QwikDev/qwik/pull/7204))

- 🐞🩹 find correct context after rendering empty array (by [@Varixo](https://github.com/Varixo) in [#7234](https://github.com/QwikDev/qwik/pull/7234))

- 🐞🩹 textarea with null value (by [@Varixo](https://github.com/Varixo) in [#7196](https://github.com/QwikDev/qwik/pull/7196))

- 🐞🩹 event handlers in loops (by [@gimonaa](https://github.com/gimonaa) in [#7085](https://github.com/QwikDev/qwik/pull/7085))

- 🐞🩹 destructured props for inline components (by [@Varixo](https://github.com/Varixo) in [#7190](https://github.com/QwikDev/qwik/pull/7190))

- 🐞🩹 serialize var prop (by [@Varixo](https://github.com/Varixo) in [#7193](https://github.com/QwikDev/qwik/pull/7193))

## 2.0.0-alpha.4

### Patch Changes

- 🐞🩹 encode the `q:subs` property (by [@Varixo](https://github.com/Varixo) in [#7088](https://github.com/QwikDev/qwik/pull/7088))

- ✨ move signal invalidation to the scheduler (by [@Varixo](https://github.com/Varixo) in [#7088](https://github.com/QwikDev/qwik/pull/7088))

- ✨ better node attributes serialization (by [@Varixo](https://github.com/Varixo) in [#7088](https://github.com/QwikDev/qwik/pull/7088))

- 🐞🩹 serialize virtual props for DOM elements (by [@Varixo](https://github.com/Varixo) in [#7088](https://github.com/QwikDev/qwik/pull/7088))

## 2.0.0-alpha.3

### Patch Changes

- 🐞🩹 prevent multiple store deserialization (by [@Varixo](https://github.com/Varixo) in [#7155](https://github.com/QwikDev/qwik/pull/7155))

- 🐞🩹 using ref inside useContext (by [@Varixo](https://github.com/Varixo) in [#7132](https://github.com/QwikDev/qwik/pull/7132))

- 🐞🩹 types error when migrating to V2 with `moduleResulution: "node"` (by [@shairez](https://github.com/shairez) in [#7159](https://github.com/QwikDev/qwik/pull/7159))

- 🐞🩹 replacing projection content with null or undefined (by [@Varixo](https://github.com/Varixo) in [#7148](https://github.com/QwikDev/qwik/pull/7148))

## 2.0.0-alpha.2

### Patch Changes

- 🐞🩹 serialization of an array of refs (by [@Varixo](https://github.com/Varixo) in [#7106](https://github.com/QwikDev/qwik/pull/7106))

- 🛠 more descriptive HTML streaming error message (by [@Varixo](https://github.com/Varixo) in [#7105](https://github.com/QwikDev/qwik/pull/7105))

## 2.0.0-alpha.1

### Patch Changes

- 🐞🩹 reduced number of errors "Cannot serialize function" during serialization (by [@Varixo](https://github.com/Varixo) in [#7066](https://github.com/QwikDev/qwik/pull/7066))

## 2.0.0-alpha.0

### Major Changes

- BREAKING: remove HTML-related types. Use PropsOf instead. (by [@wmertens](https://github.com/wmertens) in [#7045](https://github.com/QwikDev/qwik/pull/7045))

- 💥**BREAKING**: `useComputed` no longer allows Promise returns. (meaning it is strictly sync) Instead, use `useSignal` and `useTask` together to perform async signal updates (by [@wmertens](https://github.com/wmertens) in [#6907](https://github.com/QwikDev/qwik/pull/6907))

- `qwik-labs` package has been removed in favor of experimental features. (by [@shairez](https://github.com/shairez) in [#7025](https://github.com/QwikDev/qwik/pull/7025))
  So the "Insights" vite plugin and components have been moved to core as an experimental feature.

  In order to use it, you need to -

  **1)** add `insights` to the experimental array in `vite.config.ts`:

  ```ts
  qwikVite({
    experimental: ['insights']
  }),
  ```

  **2)** Import and use the `qwikInsights` vite plugin from `@qwik.dev/core/insights/vite`:

  ```ts
  import { qwikInsights } from '@qwik.dev/core/insights/vite';
  ```

  **3)** import the `<Insights>` component from `@qwik.dev/core/insights` and use it in your `root.tsx` file: :

  ```tsx title="root.tsx"
  import { Insights } from '@qwik.dev/core/insights';

  // ...rest of root.tsx file

  return (
    <Insights publicApiKey="..." postUrl="..." />
    /* ...qwik app */
  );
  ```

- BREAKING: the Typescript exports were trimmed down to the bare minimum. If there are types you are missing, open an issue. (by [@wmertens](https://github.com/wmertens) in [#7045](https://github.com/QwikDev/qwik/pull/7045))

### Minor Changes

- ✨ new integration tests that are running with the optimizer (by [@Varixo](https://github.com/Varixo) in [#7055](https://github.com/QwikDev/qwik/pull/7055))

- ✨ new simpler signals implementation with lazy useComputed$ execution, only when is needed (by [@Varixo](https://github.com/Varixo) in [#7055](https://github.com/QwikDev/qwik/pull/7055))

- ✨ added the scheduler to sort chores execution and have more predictable behavior (by [@Varixo](https://github.com/Varixo) in [#7055](https://github.com/QwikDev/qwik/pull/7055))

- ✨ new faster serialization system (by [@Varixo](https://github.com/Varixo) in [#7055](https://github.com/QwikDev/qwik/pull/7055))

- ✨ new CSR and SSR rendering written from scratch to speed up performance, improve code readability, and make the code easier to understand for new contributors (by [@Varixo](https://github.com/Varixo) in [#7055](https://github.com/QwikDev/qwik/pull/7055))

### Patch Changes

- 🐞🩹 do not trigger effects if computed value is not changed (by [@Varixo](https://github.com/Varixo) in [#6996](https://github.com/QwikDev/qwik/pull/6996))

## 1.19.0

### Minor Changes

- ✨ `untrack()` now accepts signals and stores directly, as well as accepting arguments when you pass a function. This makes retrieving values without subscribing to them more efficient. (by [@wmertens](https://github.com/wmertens) in [#8247](https://github.com/QwikDev/qwik/pull/8247))

### Patch Changes

- 🐞🩹 we now prevent merging useVisibleTask$ code together with other segments to prevent overpreloading when their entry contains a lot of transitive imports. (by [@maiieul](https://github.com/maiieul) in [#8275](https://github.com/QwikDev/qwik/pull/8275))

- 🐞🩹 duplicated preload bundles in SSR preload (by [@chebanenko](https://github.com/chebanenko) in [#8248](https://github.com/QwikDev/qwik/pull/8248))

- ⚡️: the core.js and preloader.js references in q-manifest and bundle-graph are now filtered out for smaller outputs. (by [@maiieul](https://github.com/maiieul) in [#8278](https://github.com/QwikDev/qwik/pull/8278))

## 1.18.0

### Minor Changes

- PERF: Computed signals now only trigger listeners if their value has changed (by [@wmertens](https://github.com/wmertens) in [#8148](https://github.com/QwikDev/qwik/pull/8148))

### Patch Changes

- execute cleanup cb for all component tree while calling dispose.cleanup method returned by render fn (by [@sashkashishka](https://github.com/sashkashishka) in [#8164](https://github.com/QwikDev/qwik/pull/8164))

- 🐞🩹 useResource's onRejected now catches errors again; preventing unhandled errors in test environments. (by [@maiieul](https://github.com/maiieul) in [#8197](https://github.com/QwikDev/qwik/pull/8197))

- ✨ `qwik add compiled-i18` now adds easy i18n to your app. (by [@wmertens](https://github.com/wmertens) in [#8177](https://github.com/QwikDev/qwik/pull/8177))

## 1.17.2

## 1.17.1

### Patch Changes

- 🐞🩹 the bunding won't lead to circular dependencies in qwik-astro apps anymore. (by [@maiieul](https://github.com/maiieul) in [#8052](https://github.com/QwikDev/qwik/pull/8052))

- ✨ The optimizer is now built with a recent Rust toolchain. Fresher bits! (by [@wmertens](https://github.com/wmertens) in [#8040](https://github.com/QwikDev/qwik/pull/8040))

## 1.17.0

### Minor Changes

- 🐞🩹 Qwik now leverages Rollup's new `output.onlyExplicitManualChunks` feature, which improves preloading performance and reduces cache invalidation for a snappier user experience. (by [@maiieul](https://github.com/maiieul) in [#7982](https://github.com/QwikDev/qwik/pull/7982))

- ✨ the qwikloader can now be inlined again if required (for testing or specific network conditions). Pass `qwikLoader: 'inline'` to the render options. (by [@wmertens](https://github.com/wmertens) in [#8008](https://github.com/QwikDev/qwik/pull/8008))

### Patch Changes

- 🐞🩹 The Deno integration now builds successfully with version v2.4.3 and above. (by [@gioboa](https://github.com/gioboa) in [#7913](https://github.com/QwikDev/qwik/pull/7913))

- TEST: qwik react mount and unmount (by [@sashkashishka](https://github.com/sashkashishka) in [#7950](https://github.com/QwikDev/qwik/pull/7950))

- 🐞🩹 solve type error when using async \_resolved function (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7426](https://github.com/QwikDev/qwik/pull/7426))

- 🐞🩹 Click-to-Component is now more reliable across platforms (by [@wmertens](https://github.com/wmertens) in [#7923](https://github.com/QwikDev/qwik/pull/7923))

- 🛠 add qwik react e2e test runs to ci (by [@sashkashishka](https://github.com/sashkashishka) in [#7952](https://github.com/QwikDev/qwik/pull/7952))

## 1.16.1

### Patch Changes

- 🐞🩹 The entry.ssr renderToStream `preloader.preloadProbability` option is now deprecated because this could cause performance issues with bundles fetched on click instead of being preloaded ahead of time. (The preloader still relies on probabilities to know preload the most likely bundles first) (by [@maiieul](https://github.com/maiieul) in [#7847](https://github.com/QwikDev/qwik/pull/7847))

- 🐞🩹 Link prefetch now always preloads Link prefetch bundles on monorepos (by [@maiieul](https://github.com/maiieul) in [#7835](https://github.com/QwikDev/qwik/pull/7835))

- 🐞🩹 Rollup's hoistTranstiveImports is now set to `false` because the hoisting added unnecessary bundles to be preloaded to the bundle-graph static imports graph. This could lead to a suboptimal preloading experience. (by [@maiieul](https://github.com/maiieul) in [#7850](https://github.com/QwikDev/qwik/pull/7850))

- 🛠 Add check-client command to verify bundle freshness (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7517](https://github.com/QwikDev/qwik/pull/7517))

- ✨ All qwik packages are now marked as side effect free in their package.json. This should remove a few unecessary empty imports added by rollup and then not tree-shaken like `import "./preloader.js"`. (by [@maiieul](https://github.com/maiieul) in [#7908](https://github.com/QwikDev/qwik/pull/7908))

- 🐞🩹 unmount qwikify react root alongside with qwik component (by [@sashkashishka](https://github.com/sashkashishka) in [#7864](https://github.com/QwikDev/qwik/pull/7864))

- 🐞🩹 preloader now preloads bundles as long as they are part of the current viewport's bundles graph, even if their probability is very small (by [@maiieul](https://github.com/maiieul) in [#7836](https://github.com/QwikDev/qwik/pull/7836))

- ✨ maxIdlePreloads is now constant over time so you know for sure how many bundles will be preloaded concurrently during idle. (by [@maiieul](https://github.com/maiieul) in [#7846](https://github.com/QwikDev/qwik/pull/7846))

- 🛠 use patched domino instead of qwik-dom (by [@gioboa](https://github.com/gioboa) in [#7842](https://github.com/QwikDev/qwik/pull/7842))

- 🐞🩹 Qwik is now smarter at bundling non QRL source files and qwik libraries modules (e.g. helpers, enums, inline components, etc.) together. (by [@maiieul](https://github.com/maiieul) in [#7888](https://github.com/QwikDev/qwik/pull/7888))

## 1.16.0

### Minor Changes

- ✨ bump Vite to v7 (by [@gioboa](https://github.com/gioboa) in [#7762](https://github.com/QwikDev/qwik/pull/7762))

### Patch Changes

- 🐞🩹 Keeping the service worker components now properly unregisters them. (by [@maiieul](https://github.com/maiieul) in [#7781](https://github.com/QwikDev/qwik/pull/7781))

- 🛠 remove a grace period before unregistering events from qwikloader (by [@Varixo](https://github.com/Varixo) in [#7818](https://github.com/QwikDev/qwik/pull/7818))

- 🐞🩹 Keeping the service worker components now also removes their associated Cache storage. (by [@maiieul](https://github.com/maiieul) in [#7782](https://github.com/QwikDev/qwik/pull/7782))

- 🐞🩹 fix up open in editor feature (by [@LazyClicks](https://github.com/LazyClicks) in [#7785](https://github.com/QwikDev/qwik/pull/7785))

- 🐞🩹 SSR was missing some places with nonce for CSP. Now CSP should work even when strict-dynamic (by [@wmertens](https://github.com/wmertens) in [#7776](https://github.com/QwikDev/qwik/pull/7776))

## 1.15.0

### Minor Changes

- 🐞🩹 the preloader bundle graph file is now built as an asset. This is cleaner and avoids i18n translation of the file. (by [@wmertens](https://github.com/wmertens) in [#7650](https://github.com/QwikDev/qwik/pull/7650))

### Patch Changes

- 🐞🩹 Use correct working directory for Deno environment (by [@siguici](https://github.com/siguici) in [#7699](https://github.com/QwikDev/qwik/pull/7699))

- :zap: the qwikloader is no longer embedded in the SSR results. Instead, the same techniques are used as for the preloader to ensure that the qwikloader is active as soon as possible, loaded from a separate bundle. This reduces SSR page size by several kB end ensures that subsequent qwikloader loads are nearly instant. (by [@wmertens](https://github.com/wmertens) in [#7613](https://github.com/QwikDev/qwik/pull/7613))

- 🐞🩹 Removed backdrop-filter of vite-error-overlay to prevent perf issues with multiple errors (by [@intellix](https://github.com/intellix) in [#7676](https://github.com/QwikDev/qwik/pull/7676))

- 🐞🩹 assetsDir and debug:true will no longer break your application. (by [@maiieul](https://github.com/maiieul) in [#7638](https://github.com/QwikDev/qwik/pull/7638))

- 🐞🩹 We now also output the preloader as .cjs for non esm environments (e.g. jest 29 and below). (by [@maiieul](https://github.com/maiieul) in [#7736](https://github.com/QwikDev/qwik/pull/7736))

- 🐞🩹 cypress component tests became slow in 1.9.1. This is now fixed. (by [@maiieul](https://github.com/maiieul) in [#7736](https://github.com/QwikDev/qwik/pull/7736))

- ✨ q-manifest.json now also includes the generated assets (by [@wmertens](https://github.com/wmertens) in [#7650](https://github.com/QwikDev/qwik/pull/7650))

- 🐞🩹 support q-manifest resolution under Bun runtime (#7565) (by [@siguici](https://github.com/siguici) in [#7669](https://github.com/QwikDev/qwik/pull/7669))

- 🐞🩹 set correct script type for qwik loader (by [@Varixo](https://github.com/Varixo) in [#7710](https://github.com/QwikDev/qwik/pull/7710))

- 🛠 update devDependencies and configurations (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7695](https://github.com/QwikDev/qwik/pull/7695))

## 1.14.1

## 1.14.0

### Minor Changes

- ✨ Major improvements to prefetching with automatic bundle preloading (by [@wmertens](https://github.com/wmertens) in [#7453](https://github.com/QwikDev/qwik/pull/7453))
  - This removes the need for service workers, and instead utilize `modulepreload` link tags for better browser integration.
  - Improves initial load performance by including dynamic imports in the prefetch
  - Reduces complexity while maintaining similar (and even better) functionality
  - Enables some preloading capabilities in dev mode (SSR result only)
  - Includes path-to-bundle mapping in bundle graph (this improves the experience using the `<Link>` component, AKA "single page app" mode)
  - Server now has built-in manifest support (so no need to pass `manifest` around)
  - Moves insights-related build code to insights plugin

  ***

  ⚠️ **ATTENTION:**
  - **Keep** your service worker code as is (either `<ServiceWorkerRegister/>` or `<PrefetchServiceWorker/>`).
  - **Configure** your server to provide long caching headers.

  **Service Worker:**

  This new implementation will use it to uninstall the current service worker to reduce the unnecessary duplication.

  The builtin service workers components are deprecated but still exist for backwards compatibility.

  ⚠️ **IMPORTANT: Caching Headers:**

  The files under build/ and assets/ are named with their content hash and may therefore be cached indefinitely. Typically you should serve `build/*` and `assets/*` with `Cache-Control: public, max-age=31536000, immutable`.

  However, if you changed the rollup configuration for output filenames, you will have to adjust the caching configuration accordingly.

  ***

  You can configure the preload behavior in your SSR configuration:

  ```ts
  // entry.ssr.ts
  export default function (opts: RenderToStreamOptions) {
    return renderToStream(<Root />, {
      preload: {
        // Enable debug logging for preload operations
        debug: true,
        // Maximum simultaneous preload links
        maxIdlePreloads: 5,
        // Minimum probability threshold for preloading
        preloadProbability: 0.25
        // ...and more, see the type JSDoc on hover
      },
      ...opts,
    });
  }
  ```

  #### Optional for legacy apps:

  For legacy apps that still need service worker functionality, you can add it back using:

  ```bash
  npm run qwik add service-worker
  ```

  This will add a basic service worker setup that you can customize for specific caching strategies, offline support, or other PWA features beyond just prefetching.

### Patch Changes

- 🐞🩹 linting errors which were previously being ignored across the monorepo. (by [@better-salmon](https://github.com/better-salmon) in [#7418](https://github.com/QwikDev/qwik/pull/7418))

- 🐞🩹 now qwikloader is loaded only once in all cases (by [@wmertens](https://github.com/wmertens) in [#7506](https://github.com/QwikDev/qwik/pull/7506))

## 1.13.0

### Minor Changes

- The `useTask# @builder.io/qwik function's `eagerness` option is deprecated and will be removed in version 2. (by [@sreeisalso](https://github.com/sreeisalso) in [#7345](https://github.com/QwikDev/qwik/pull/7345))

### Patch Changes

- 🐞🩹 Error boundary `ErrorBoundary` and fix `useErrorBoundary` (by [@damianpumar](https://github.com/damianpumar) in [#7342](https://github.com/QwikDev/qwik/pull/7342))

- 🐞 🩹 The qwik-city ServiceWorkerRegister and qwik PrefetchServiceWorker now prefetch all their qrls to prevent under-prefetching (by [@maiieul](https://github.com/maiieul) in [#7417](https://github.com/QwikDev/qwik/pull/7417))

- 🐞🩹 When csr is true, it causes a crash because resolve cannot be null as the second parameter (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7420](https://github.com/QwikDev/qwik/pull/7420))

- updated drizzle to latest version (by [@sreeisalso](https://github.com/sreeisalso) in [#7288](https://github.com/QwikDev/qwik/pull/7288))

- 🐞 fix(rollup): improve manualChunks logic to minimize over-prefetching (by [@maiieul](https://github.com/maiieul) in [#7362](https://github.com/QwikDev/qwik/pull/7362))

- ✨ Add the ability to see chunks names in preview/production environments to facilitate debugging of production-only bugs (by [@maiieul](https://github.com/maiieul) in [#7293](https://github.com/QwikDev/qwik/pull/7293))

- Emit an CustomEvent `qviewTransition` when view transition starts. (by [@GrandSchtroumpf](https://github.com/GrandSchtroumpf) in [#7237](https://github.com/QwikDev/qwik/pull/7237))

- ✨ Ability to keep using tailwind v3 through the cli (by [@maiieul](https://github.com/maiieul) in [#7403](https://github.com/QwikDev/qwik/pull/7403))

- dev server now correctly handles css and js importers, also hmr persistence (by [@thejackshelton](https://github.com/thejackshelton) in [#7389](https://github.com/QwikDev/qwik/pull/7389))

- 🐞🩹 set default value of lint to false to improve the execution performance (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7425](https://github.com/QwikDev/qwik/pull/7425))

- 🐞🩹 manual QRL grouping now works again. This is needed for Insights to work. (by [@wmertens](https://github.com/wmertens) in [#7444](https://github.com/QwikDev/qwik/pull/7444))

## 1.12.1

### Patch Changes

- 📃 update turso integration keywords, add contributor (by [@A2-NieR](https://github.com/A2-NieR) in [#7215](https://github.com/QwikDev/qwik/pull/7215))

- ✨ tailwindcss v4 integration (by [@sreeisalso](https://github.com/sreeisalso) in [#7274](https://github.com/QwikDev/qwik/pull/7274))

- 🐞🩹 remove usage of `computedStyleMap` (by [@Varixo](https://github.com/Varixo) in [#7252](https://github.com/QwikDev/qwik/pull/7252))

- 📃 remove shop (by [@gioboa](https://github.com/gioboa) in [#7221](https://github.com/QwikDev/qwik/pull/7221))

- 🐞🩹 error in the middleware occurs 404 (by [@JerryWu1234](https://github.com/JerryWu1234) in [#6951](https://github.com/QwikDev/qwik/pull/6951))

- 🐞🩹 changed turso createClient import to work with file urls, updated docs note with info & link to the corresponding section in the turso docs (by [@A2-NieR](https://github.com/A2-NieR) in [#7211](https://github.com/QwikDev/qwik/pull/7211))

- 📃 add Qwik blog + articles (by [@gioboa](https://github.com/gioboa) in [#7214](https://github.com/QwikDev/qwik/pull/7214))

- 🐞🩹 input's value is string when passing number (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7249](https://github.com/QwikDev/qwik/pull/7249))

## 1.12.0

### Minor Changes

- ✨ The build constants `isDev`, `isBrowser` and `isServer` are now exported from `@builder.io/qwik` directly, so they are more discoverable and easier to add. `@builder.io/qwik/build` still remains. (by [@wmertens](https://github.com/wmertens) in [#7138](https://github.com/QwikDev/qwik/pull/7138))

### Patch Changes

- 🐞🩹 add subscription when doing `"prop" in store` (by [@revintec](https://github.com/revintec) in [#7071](https://github.com/QwikDev/qwik/pull/7071))

- 🐞🩹 `stoppropagation` functionality (by [@shairez](https://github.com/shairez) in [#7102](https://github.com/QwikDev/qwik/pull/7102))

## 1.11.0

### Minor Changes

- CHORE: Prepare backwards compatibility for V1 libraries in V2. (by [@wmertens](https://github.com/wmertens) in [#7044](https://github.com/QwikDev/qwik/pull/7044))

  We move internal fields `immutableProps` and `flags` out of JSXNode as they are not meant for public use.

  This will allow projects using older V1 libraries to continue to work with the Qwik V2 by adding the following `package.json` changes:

  ```json
  {
    "dependencies": {
      "@builder.io/qwik": "^1.11.0",
      "@qwik.dev/core": "^2.0.0"
    }
  }
  ```

  And will prevent typescript errors when using libraries which haven't upgraded to V2 yet.

- ✨ add monorepo support to the `qwik add` command by adding a `projectDir` param (by [@shairez](https://github.com/shairez) in [#7059](https://github.com/QwikDev/qwik/pull/7059))

  That way you can run `qwik add --projectDir=packages/my-package` and it will add the feature to the specified project/package (sub) folder, instead of the root folder.

## 1.10.0

### Minor Changes

- Async functions in `useComputed` are deprecated. (by [@wmertens](https://github.com/wmertens) in [#7013](https://github.com/QwikDev/qwik/pull/7013))

  **Why?**
  - Qwik can't track used signals after the first await, which leads to subtle bugs.
  - When calculating the first time, it will see it's a promise and it will restart the render function.
  - Both `useTask` and `useResource` are available, without these problems.

  In v2, async functions won't work.

  Again, to get the same functionality use `useTask` or `useResource` instead, or this function:

  ```tsx
  export const useAsync$ = (qrlFn: QRL<() => Promise<any>>) => {
    const sig = useSignal();
    useTask(({ track }) => {
      const result = track(qrlFn);
      if (result && 'then' in result) {
        result.then(
          (val) => (sig.value = val),
          (err) => {
            console.error('async computed function threw!', err);
            throw error;
          }
        );
      } else {
        sig.value = result;
      }
    });
    return sig;
  };
  ```

- ✨ Expose `unwrapStore` as a low level AP (by [@GrandSchtroumpf](https://github.com/GrandSchtroumpf) in [#6960](https://github.com/QwikDev/qwik/pull/6960))

  This enables developers to clone the content of a `useStore()` using `structureClone` or IndexedDB

### Patch Changes

- 📃 fix useResource docs example & remove unused demo (by [@ianlet](https://github.com/ianlet) in [#6893](https://github.com/QwikDev/qwik/pull/6893))

- 🐞🩹 QRL segment filenames are no longer lowercased. This was giving trouble with parent lookups in dev mode and there was no good reason for it. (by [@wmertens](https://github.com/wmertens) in [#7003](https://github.com/QwikDev/qwik/pull/7003))

- 🐞🩹 the type for `<textarea>` now accepts text children, as per spec. (by [@wmertens](https://github.com/wmertens) in [#7016](https://github.com/QwikDev/qwik/pull/7016))

- 🐞🩹 dev-mode QRL paths are now handled by Vite so they are the same as the parent paths. You can see this in the Sources section of the browser devtools, where the segments are now always next to their parents (when the parent is loaded). (by [@wmertens](https://github.com/wmertens) in [#7037](https://github.com/QwikDev/qwik/pull/7037))

- 🐞🩹 `vite` is now a peer dependency of `qwik`, `qwik-city`, `qwik-react` and `qwik-labs`, so that there can be no duplicate imports. This should not have consequences, since all apps also directly depend on `vite`. (by [@wmertens](https://github.com/wmertens) in [#6945](https://github.com/QwikDev/qwik/pull/6945))

- ✨ sync$ QRLs will now be serialized into the HTML in a shorter form (by [@wmertens](https://github.com/wmertens) in [#6944](https://github.com/QwikDev/qwik/pull/6944))

- 🐞🩹 cli build command appearing to "hang" on errors (by [@shairez](https://github.com/shairez) in [#6943](https://github.com/QwikDev/qwik/pull/6943))

- ✨ Allow setting `linkFetchPriority` for modulepreload links in the prefetch strategy. Also fix the links in dev mode (by [@GrandSchtroumpf](https://github.com/GrandSchtroumpf) in [#6947](https://github.com/QwikDev/qwik/pull/6947))

## 1.9.1

### Patch Changes

- ✨ showing qrl parent names. (by [@wmertens](https://github.com/wmertens) in [#6881](https://github.com/QwikDev/qwik/pull/6881))
  in dev mode, qrl segments now start with their parent filename so it's easy to see where they came from. Furthermore, in production builds these filenames are also used so that origins in `q-manifest.json` are easy to understand.

- 🐞🩹 Optimizer now ignores unknown deps in graph that caused crashes during build (by [@wmertens](https://github.com/wmertens) in [#6888](https://github.com/QwikDev/qwik/pull/6888))

- 🐞🩹 Do not allow object methods to be serialized with style prop (by [@jakovljevic-mladen](https://github.com/jakovljevic-mladen) in [#6932](https://github.com/QwikDev/qwik/pull/6932))

- 🐞🩹 In dev mode, changes to QRLs now explicitly invalidate the segment so that the browser will reload it (by [@wmertens](https://github.com/wmertens) in [#6938](https://github.com/QwikDev/qwik/pull/6938))

## 1.9.0

### Patch Changes

- ✨ Introducing the `experimental[]` option to the Vite plugin. This allows you to opt in to features that are not guaranteed to have a stable API. (by [@wmertens](https://github.com/wmertens) in [#6880](https://github.com/QwikDev/qwik/pull/6880))

- 🐞🩹 fix typo in using useStore() (by [@zaynet](https://github.com/zaynet) in [#6875](https://github.com/QwikDev/qwik/pull/6875))

- 🐞🩹 gracefully handle image dimensions service errors (by [@JerryWu1234](https://github.com/JerryWu1234) in [#6855](https://github.com/QwikDev/qwik/pull/6855))

- ✨ Lib builds no longer perform qwik transformation. (by [@wmertens](https://github.com/wmertens) in [#6850](https://github.com/QwikDev/qwik/pull/6850))

  This prevents using unstable internal APIs, and doesn't make a difference for the end user. Library authors are strongly urged to push a new library patch version built with this qwik version, and to add `| ^2.0.0` to their accepted qwik version range.

- 🐞🩹 SSG Link component strips search parameters (by [@JerryWu1234](https://github.com/JerryWu1234) in [#6778](https://github.com/QwikDev/qwik/pull/6778))

- 🐞🩹 The PrefetchServiceWorker now has a more efficient graph and only prefetches direct imports and, at a lower priority, task QRL segments. This greatly improves its load performance. (by [@wmertens](https://github.com/wmertens) in [#6853](https://github.com/QwikDev/qwik/pull/6853))

## 1.8.0

### Minor Changes

- Updated SWC parser means that the optimizer now understands `import ... with` syntax and that enums are replaced with numbers where possible. (by [@wmertens](https://github.com/wmertens) in [#6005](https://github.com/QwikDev/qwik/pull/6005))

- The optimizer plugin will now rely on Rollup to group QRL segments. It will only provide hints on which segments fit well together. The result of this change is that now code splitting happens during the transform phase only, and other Rollup/Vite plugins (such as css-in-js plugins) can transform the code before Qwik transforms it. (by [@wmertens](https://github.com/wmertens) in [#6670](https://github.com/QwikDev/qwik/pull/6670))

- The default asset filenames in the build have changed. Now they are under `assets/hash-name.ext`, so they are clearly separated from code. (by [@wmertens](https://github.com/wmertens) in [#5745](https://github.com/QwikDev/qwik/pull/5745))

### Patch Changes

- The `fileFilter` option to `qwikVite()` now always allows `*.qwik.{m,c,}js` files so that QRLs in libraries can be processed. (by [@wmertens](https://github.com/wmertens) in [#6760](https://github.com/QwikDev/qwik/pull/6760))

## 1.7.3

## 1.7.2

### Patch Changes

- Library builds now correctly generate \_fnSignal calls again. Any Qwik library that exports components should be built again. (by [@wmertens](https://github.com/wmertens) in [#6732](https://github.com/QwikDev/qwik/pull/6732))

- - built files are now under dist/ or lib/. All tools that respect package export maps should just work. (by [@wmertens](https://github.com/wmertens) in [#6715](https://github.com/QwikDev/qwik/pull/6715))
    If you have trouble with Typescript, ensure that you use `moduleResolution: "Bundler"` in your `tsconfig.json`.
  - `@qwik.dev/core` no longer depends on `undici`

- fix dev mode on windows (by [@Varixo](https://github.com/Varixo) in [#6713](https://github.com/QwikDev/qwik/pull/6713))
