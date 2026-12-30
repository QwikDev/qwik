# Optimizer words

## Optimizer

- optimizer: ✅ optimizer; Qwik optimizer; transforms; emits ❌ compiler; Qwik compiler; compiles;
  outputs
  - `createOptimizer()`: ✅ `createOptimizer()` ❌ optimizer instance; `new Optimizer()`
  - Rust optimizer: ✅ Rust optimizer; `@qwik.dev/optimizer` ❌ SWC optimizer; reference optimizer
    - NAPI binding: ✅ NAPI binding; native binding ❌ platform binding
    - WASM binding: ✅ WASM binding ❌ wasm build
  - TypeScript optimizer: ✅ TypeScript optimizer; TS optimizer; `@qwik.dev/ts-optimizer` ❌ OXC
    optimizer
    - worker pool: ✅ worker pool; `QWIK_TS_OPTIMIZER_WORKERS` ❌ workers; worker threads
- `$` boundary: ✅ `$` boundary; QRL boundary ❌ serialization boundary; lazy-loaded boundary; dollar
  boundary; QRL scope
  - `$` function: ✅ `$` function; `$`-suffixed function ❌ marker; marker function
    - custom `$` function: ✅ custom `$` function; `implicit$FirstArg()` ❌ custom marker; custom
      inlined function
- segment: ✅ segment; QRL segment; extracts ❌ symbol; chunk; QRL chunk; hook; splits out
  - symbol: ✅ symbol; symbol name ❌ segment; QRL name
    - symbol hash: ✅ symbol hash ❌ content hash
  - `ctxName`: ✅ `ctxName` ❌ hook name; marker name; callee name
  - `ctxKind`: ✅ `ctxKind` ❌ segment kind; extraction kind
  - stripped segment: ✅ stripped segment; `stripCtxName`; `stripEventHandlers`; strips ❌ noop
    segment; removes; drops
  - empty segment: ✅ empty segment ❌ noop segment
- chunk: ✅ chunk ❌ bundle; QRL chunk; segment
- parent module: ✅ parent module ❌ root module; root; parent
  - moved declaration: ✅ moved declaration; moves ❌ variable migration; migrated variable; migrates
  - auto-export: ✅ auto-export; `_auto_` export ❌ re-export
- captures: ✅ captures; captured variables ❌ closure; closed-over variables; closure variables;
  lexical scope; scoped identifiers; closes over
  - capture lifting: ✅ capture lifting; `q:p`; `q:ps`; lifts ❌ loop params; iteration item;
    hoisting; hoists
- QRL hoisting: ✅ QRL hoisting; hoists ❌ hoisting; lifts
- entry strategy: ✅ entry strategy; `entryStrategy` ❌ chunking strategy
  - `segment`: ✅ `segment` ❌ `hook`
  - `smart`: ✅ `smart` ❌ `component`
  - `hoist`: ✅ `hoist` ❌ hoisting
  - `inline`: ✅ `inline` ❌ inlining
  - `single`: ✅ `single` ❌ single bundle
  - `manual`: ✅ `manual` ❌ `manualChunks`; `advancedChunks`
- `mode`: ✅ `mode`; emit mode ❌ build mode; `buildMode`
  - `mode: 'dev'`: ✅ `mode: 'dev'` ❌ dev mode; development mode
  - `mode: 'prod'`: ✅ `mode: 'prod'` ❌ prod mode; production mode
  - `mode: 'lib'`: ✅ `mode: 'lib'` ❌ lib mode; library mode
- const replacement: ✅ const replacement; replaces ❌ const folding; folding; folds
- dead code elimination: ✅ dead code elimination; DCE; eliminates ❌ tree shaking; shakes
- JSX transform
  - `_jsxSorted()`: ✅ `_jsxSorted()` ❌ `jsx()`; `createElement()`; `h()`
    - const props: ✅ const props; const-props bag ❌ immutable props; static props
    - var props: ✅ var props; var-props bag ❌ dynamic props
  - `_fnSignal()`: ✅ `_fnSignal()` ❌ derived signal
    - hoisted signal function: ✅ hoisted signal function; `_hfN` ❌ hoisting
- optimizer diagnostic: ✅ optimizer diagnostic; `Diagnostic`; reports ❌ lint error; compile error;
  raises; logs
  - `@qwik-disable-next-line`: ✅ `@qwik-disable-next-line`; optimizer hint ❌
    `eslint-disable-next-line`; optimizer directive

## Vite

- `qwikVite()`: ✅ `qwikVite()`; Qwik Vite plugin ❌ Qwik plugin; optimizer plugin; Vite plugin
  - `debug`: ✅ `debug`; debug build ❌ debug mode
  - `csr`: ✅ `csr`; CSR mode ❌ SPA mode
- dev server: ✅ dev server; dev mode; Vite dev server; `vite dev`; starts; serves ❌ serve mode;
  local server; boots; spins up
  - HMR: ✅ HMR; hot module replacement; `devTools.hmr`; replaces ❌ hot reload; live reload; Fast
    Refresh; hot reloads; refreshes
  - Click-to-Source: ✅ Click-to-Source; `devTools.clickToSource` ❌ Qwik inspector; dev inspector;
    click-to-component
- preview server: ✅ preview server; `vite preview`; starts; serves ❌ preview mode; local server;
  boots; spins up
- production build: ✅ production build; `buildMode: 'production'` ❌ prod build; prod mode;
  production mode
- development build: ✅ development build; `buildMode: 'development'` ❌ dev build; dev mode;
  development mode
- client build: ✅ client build; `target: 'client'` ❌ client bundle; browser build
- SSR build: ✅ SSR build; server build; `target: 'ssr'` ❌ server bundle; SSR bundle
- library build: ✅ library build; `target: 'lib'` ❌ lib mode; library mode

## Rolldown

- `qwikRolldown()`: ✅ `qwikRolldown()` ❌ `qwikRollup()`; Rollup plugin
- bundle: ✅ bundle; bundles; loads ❌ chunk; output file; ships; chunks
  - `codeSplitting`: ✅ `codeSplitting` ❌ `manualChunks`; `advancedChunks`
- tree shaking: ✅ tree shaking; tree-shakes ❌ dead code elimination; DCE; eliminates

## Build

- Qwik library: ✅ Qwik library; `.qwik.mjs` ❌ vendor; `vendorRoots`; third-party library
- server-only module: ✅ server-only module; `*.server.ts` ❌ server module; server file
- `q-manifest.json`: ✅ `q-manifest.json`; client manifest; `QwikManifest` ❌ manifest; app manifest
  - `getClientManifest()`: ✅ `getClientManifest()` ❌ `@qwik-client-manifest`
  - `resolveManifest()`: ✅ `resolveManifest()`; `ResolvedManifest` ❌ manifest lookup; load manifest
  - `mapping`: ✅ `mapping` ❌ `symbolMapper`
- build constants
  - `isServer`: ✅ `isServer` ❌ `typeof window === 'undefined'`; `import.meta.env.SSR`
  - `isBrowser`: ✅ `isBrowser` ❌ `isClient`; `typeof window !== 'undefined'`
  - `isDev`: ✅ `isDev` ❌ dev mode; `import.meta.env.DEV`; `process.env.NODE_ENV`
