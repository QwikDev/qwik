# Core words

## Components

- `component$`: ✅ `component$`; component; renders; re-renders ❌ normal component; regular
  component; mounts; executes; shows
- inline component: ✅ inline component ❌ function component; functional component; inlined wrapper;
  lightweight component
- props: ✅ props ❌ attrs; inputs; arguments
  - QRL prop: ✅ QRL prop ❌ custom event prop; function prop; `PropFunction`
  - `PropsOf`: ✅ `PropsOf` ❌ `HTMLAttributes`; `ComponentProps`
- projection: ✅ projection; content projection; projects ❌ transclusion; slotted content; slots
  - `<Slot>`: ✅ `<Slot>` ❌ slot; Slot; `<slot>`
    - named slot: ✅ named slot ❌ multi-slot projection
      - `q:slot`: ✅ `q:slot` ❌ `slot` attribute
    - default slot: ✅ default slot ❌ unnamed slot
    - default content: ✅ default content ❌ fallback content; default projection; default value
  - unprojected content: ✅ unprojected content ❌ unused projection; unclaimed projection;
    un-projected
    - `q:template`: ✅ `q:template` ❌ `<template>`
- `ref`: ✅ `ref` ❌ `useRef()`; template ref; `bind:this`
- `useId()`: ✅ `useId()` ❌ unique id
- `useServerData()`: ✅ `useServerData()` ❌ `useEnvData()`
- styles
  - `useStyles$()`: ✅ `useStyles$()` ❌ inline styles; `<style>` tag
  - `useStylesScoped$()`: ✅ `useStylesScoped$()`; scoped styles ❌ scoped CSS; `<style scoped>`
    - `:global()`: ✅ `:global()` ❌ `:deep()`; `::ng-deep`
- context
  - `createContextId()`: ✅ `createContextId()` ❌ `createContext()`
  - `useContextProvider()`: ✅ `useContextProvider()` ❌ provider; `provide()`; `<Context.Provider>`
  - `useContext()`: ✅ `useContext()` ❌ `inject()`; `getContext()`
- lifecycle
  - initial render: ✅ initial render ❌ mount; on mount
  - removed: ✅ removed ❌ unmount; unmounted; destroyed

## Reactivity

- signal: ✅ signal; changes; reads; writes ❌ observable; atom; state; fires; emits; notifies
  - `useSignal()`: ✅ `useSignal()` ❌ `useState()`; `$state`
  - `createSignal()`: ✅ `createSignal()` ❌ `signal()`
  - `isSignal()`: ✅ `isSignal()` ❌ `instanceof Signal`; signal check
  - `.untrackedValue`: ✅ `.untrackedValue` ❌ `.peek()`; untracked read
  - `.trigger()`: ✅ `.trigger()` ❌ `.force()`; force update
- store: ✅ store; changes; reads; writes ❌ reactive object; reactive proxy; state; fires; emits
  - `useStore()`: ✅ `useStore()` ❌ `reactive()`; `createStore()`
    - `deep`: ✅ `deep` ❌ deep watch; `shallowReactive()`
  - `unwrapStore()`: ✅ `unwrapStore()` ❌ `toRaw()`
  - `forceStoreEffects()`: ✅ `forceStoreEffects()` ❌ force update; `forceUpdate()`
- `useConstant()`: ✅ `useConstant()` ❌ `useMemo()`; `useRef()`
- `useComputed$()`: ✅ `useComputed$()`; computed; recomputes ❌ `useMemo()`; `createMemo()`;
  re-evaluates; fires
  - async computed: ✅ async computed ❌ `useAsync$()`; `createAsync$()`; async signal
  - `ComputedSignal`: ✅ `ComputedSignal` ❌ `AsyncSignal`; `ReadonlySignal`
    - `.pending`: ✅ `.pending` ❌ `.loading`; loading; `isLoading`
    - `.error`: ✅ `.error` ❌ error state; rejection
    - `.invalidate()`: ✅ `.invalidate()` ❌ revalidate; recompute; refresh
    - `.abort()`: ✅ `.abort()` ❌ cancel
  - `abortSignal`: ✅ `abortSignal` ❌ abort controller
  - `previous`: ✅ `previous` ❌ previous value
  - `initial`: ✅ `initial` ❌ `initialData`; `placeholderData`
  - `clientOnly`: ✅ `clientOnly` ❌ `ssr: false`; browser only
- `createComputed$()`: ✅ `createComputed$()` ❌ `computed()`; factory-made computed
- `useTask$()`: ✅ `useTask$()`; task; runs; re-runs ❌ effect; `useEffect()`; watch; `useWatch$()`;
  `useMount$()`; `useServerMount$()`; `useClientMount$()`; fires; triggers; executes
  - `deferUpdates`: ✅ `deferUpdates` ❌ `blockRender`
- `useVisibleTask$()`: ✅ `useVisibleTask$()`; visible task; runs; re-runs ❌ `useClientEffect$()`;
  `useBrowserVisibleTask$()`; client effect; `onMount()`; `useEffect()`; fires; mounts
  - `strategy`: ✅ `strategy` ❌ loading strategy
    - `intersection-observer`: ✅ `intersection-observer` ❌ on visible
    - `document-ready`: ✅ `document-ready` ❌ eager mode; on load
    - `document-idle`: ✅ `document-idle` ❌ on idle; `requestIdleCallback()`
- `track()`: ✅ `track()`; tracks ❌ dependency array; deps; watches; subscribes to
- `cleanup()`: ✅ `cleanup()`; cleans up ❌ `onCleanup()`; `onDestroy()`; tears down; disposes
- `untrack()`: ✅ `untrack()` ❌ `untracked()`
- `useResource$()`: ✅ `useResource$()` ❌ `createResource()`
  - `<Resource>`: ✅ `<Resource>` ❌ Resource; `<Await>`
- subscription: ✅ subscription; subscribes; unsubscribes ❌ effect; listener; observer; listens;
  observes
- re-render: ✅ re-render; re-renders ❌ rerender; re-execute; refresh; rerenders; refreshes
- re-run: ✅ re-run; re-runs ❌ rerun; re-execute; reruns; re-executes

## Async and control flow

- `<Pending>`: ✅ `<Pending>`; shows its `fallback$`; reveals its content ❌ `<Suspense>`; Suspense;
  pending boundary; loading boundary; boundary; Pending; suspends; loads
  - `fallback$`: ✅ `fallback$` ❌ `fallback`; loading UI; spinner
  - `delay`: ✅ `delay` ❌ fallback delay; pause delay
- `<Reveal>`: ✅ `<Reveal>`; reveals ❌ `<SuspenseList>`; reveal group; Reveal; unlocks; shows
  - `order`: ✅ `order` ❌ `revealOrder`; reveal order
    - `parallel`: ✅ `parallel` ❌ independent
    - `sequential`: ✅ `sequential` ❌ `forwards`
    - `reverse`: ✅ `reverse` ❌ `backwards`
    - `together`: ✅ `together` ❌ all at once
  - `collapsed`: ✅ `collapsed` ❌ `tail`
- `<Catch>`: ✅ `<Catch>`; catches; resets ❌ `<ErrorBoundary>`; ErrorBoundary; `useErrorBoundary()`;
  error boundary; boundary; Catch; handles; recovers
  - `fallback$`: ✅ `fallback$` ❌ `fallback`; `fallbackRender`
    - `reset`: ✅ `reset` ❌ retry; `resetErrorBoundary`
    - `digest`: ✅ `digest` ❌ error code
  - `onError$`: ✅ `onError$` ❌ `onError`; `componentDidCatch`
    - `CatchInfo`: ✅ `CatchInfo` ❌ `ErrorInfo`
- `<Show>`: ✅ `<Show>` ❌ Show; `v-if`; `*ngIf`
  - `when$`: ✅ `when$` ❌ `when`; condition
  - `then$`: ✅ `then$` ❌ true branch
  - `else$`: ✅ `else$` ❌ else branch; false branch; fallback
- `<Each>`: ✅ `<Each>` ❌ Each; `<For>`; `v-for`; keyed list
  - `items`: ✅ `items` ❌ `each`
  - `item$`: ✅ `item$` ❌ row template; `renderItem`
  - `key$`: ✅ `key$` ❌ `trackBy`; `keyExtractor`

## Events

- event handler: ✅ event handler; `on…$` prop; runs ❌ event listener; listener; fires; triggers;
  executes
  - `onClick$`: ✅ `onClick$` ❌ `onClick`; `@click`; click handler
  - event handler QRL: ✅ event handler QRL; handler QRL ❌ marker; event QRL
    - `event$()`: ✅ `event$()` ❌ `$()`; `useCallback()`
  - `Event` object: ✅ `Event` object ❌ `QwikMouseEvent`; `NativeMouseEvent`; synthetic event
  - `q-e:` attribute: ✅ `q-e:` attribute ❌ `on:click`; event attribute
- modifiers
  - `preventdefault:`: ✅ `preventdefault:` ❌ `preventDefault:`; prevent default; `.prevent`
  - `stoppropagation:`: ✅ `stoppropagation:` ❌ `stopPropagation:`; stop propagation; stop bubbling;
    `.stop`
  - `passive:`: ✅ `passive:` ❌ `.passive`; `|passive`
  - `capture:`: ✅ `capture:` ❌ `onClickCapture`; `.capture`
- `sync$()`: ✅ `sync$()`; sync QRL ❌ synchronous event; synchronous handler; inline handler
- `document:on…$`: ✅ `document:on…$` ❌ global event; broadcast handler
- `window:on…$`: ✅ `window:on…$` ❌ global event; broadcast handler
- `useOn()`: ✅ `useOn()` ❌ `@HostListener()`
- `useOnDocument()`: ✅ `useOnDocument()` ❌ document listener
- `useOnWindow()`: ✅ `useOnWindow()` ❌ window listener
- `qerror`: ✅ `qerror`; `document:onQError$` ❌ error event

## QRLs

- QRL: ✅ QRL; qrl; resolves; loads ❌ marker; lazy reference; lazy-loadable reference; fetches;
  imports
  - `$()`: ✅ `$()` ❌ marker function; `$` function; dollar sign
  - `qrl()`: ✅ `qrl()` ❌ QRL constructor; `new QRL()`
  - `inlinedQrl()`: ✅ `inlinedQrl()` ❌ inline QRL; eager QRL
  - component qrl: ✅ component qrl ❌ marker
- lazy execution: ✅ lazy execution ❌ lazy loading; lazy-loaded; lazy hydration
- `worker$()`: ✅ `worker$()`; worker function ❌ `new Worker()`; background thread

## Resumability

- resumability: ✅ resumability; resumable ❌ hydration; rehydration; partial hydration; progressive
  hydration
- resume: ✅ resume; resuming; resumes ❌ hydrate; hydration; rehydration; boot; mount; wake up;
  hydrates; boots; mounts; wakes up
- container: ✅ container ❌ root; root element
  - `q:container`: ✅ `q:container` ❌ container attribute; container state
- serialization: ✅ serialization; serialize; serializes ❌ snapshot; dehydration; transfer state;
  dehydrates; snapshots
  - deserialization: ✅ deserialization; deserialize; deserializes ❌ rehydration; restore;
    rehydrates; restores
  - the state script: ✅ the state script; the `qwik/state` script ❌ `qwik/json`
  - `noSerialize()`: ✅ `noSerialize()` ❌ non-serializable; unserializable
    - `NoSerializeSymbol`: ✅ `NoSerializeSymbol` ❌ no-serialize flag; `transient`
  - `useSerializer$()`: ✅ `useSerializer$()`; serializer signal ❌ custom serializer; `toJSON()`
    - `createSerializer$()`: ✅ `createSerializer$()` ❌ `useSerializer$()`; `serializer()`
  - `SerializerSymbol`: ✅ `SerializerSymbol` ❌ serialize method; `toJSON()`
- vnode: ✅ vnode; VNode ❌ vNode; fiber

## Rendering

- SSR: ✅ SSR; server-side rendering; server-rendered ❌ universal rendering; on-demand rendering
  - `renderToStream()`: ✅ `renderToStream()` ❌ SSR; `renderToPipeableStream()`;
    `renderToReadableStream()`
  - `renderToString()`: ✅ `renderToString()` ❌ SSR; `renderToStringAsync()`
- HTML streaming: ✅ HTML streaming; streams ❌ streamed HTML; streaming; pushes; flushes
  - OOOS: ✅ OOOS; out-of-order streaming ❌ out of order streaming; out-of-order rendering; streaming
  - in-order streaming: ✅ in-order streaming ❌ streaming
  - `<SSRStream>`: ✅ `<SSRStream>` ❌ stream component; async generator
  - `<SSRStreamBlock>`: ✅ `<SSRStreamBlock>` ❌ stream boundary; flush block
- `<SSRRaw>`: ✅ `<SSRRaw>` ❌ raw HTML; unescaped HTML
- `<SSRComment>`: ✅ `<SSRComment>` ❌ HTML comment; `<!-- -->`
- backpatching: ✅ backpatching; backpatch; backpatches ❌ DOM patch; attribute fix-up; patches
  - `getQwikBackpatchExecutorScript()`: ✅ `getQwikBackpatchExecutorScript()`; backpatch executor ❌
    backpatch script; patch runner
- client render: ✅ client render; client-rendered; CSR ❌ mount
  - `render()`: ✅ `render()` ❌ mount
- `SkipRender`: ✅ `SkipRender` ❌ skip re-render; bail out
- `<RenderOnce>`: ✅ `<RenderOnce>` ❌ static subtree; `v-once`
- locale: ✅ locale ❌ language; lang
  - `getLocale()`: ✅ `getLocale()` ❌ current language; `navigator.language`
  - `withLocale()`: ✅ `withLocale()` ❌ locale context; set locale

## Preloading

- JavaScript streaming: ✅ JavaScript streaming; JS streaming ❌ streaming; lazy loading; progressive
  hydration; partial hydration
- `preloader`: ✅ `preloader`; preloads ❌ `prefetchStrategy`; prefetches
  - `preloader: false`: ✅ `preloader: false` ❌ `prefetchStrategy: null`
  - `ssrPreloads`: ✅ `ssrPreloads` ❌ early preloading
  - `maxIdlePreloads`: ✅ `maxIdlePreloads` ❌ `maxSimultaneousPreloads`; speculative preload limit;
    limit
- speculative preloads: ✅ speculative preloads ❌ prefetch; preload
  - prioritized preloads: ✅ prioritized preloads ❌ highest priority preloads; needed preloads;
    required preloads; high priority
  - idle preloads: ✅ idle preloads ❌ low-priority preloads; low priority
- queue: ✅ queue; queues; sends ❌ buffer; backlog; enqueues; flushes
  - prioritized queue: ✅ prioritized queue ❌ high-priority queue; urgent queue
  - idle queue: ✅ idle queue ❌ low-priority queue; background queue
- eager preloads: ✅ eager preloads ❌ initial preloads; upfront preloads
  - Qwik core's preload: ✅ Qwik core's preload ❌ core preload link; core prefetch
  - Qwik Router's preload: ✅ Qwik Router's preload ❌ router preload link; router prefetch
  - the preloader's preload: ✅ the preloader's preload ❌ preloader preload link
  - the bundle graph's preload: ✅ the bundle graph's preload ❌ bundle graph fetch
  - qwikloader's preload: ✅ qwikloader's preload ❌ qwikloader preload link
- bundle graph: ✅ bundle graph; `bundle-graph.json`; `bundleGraph`; fetches; reads ❌ bundlegraph;
  module graph; import graph; prefetch graph; downloads
- hint: ✅ hint ❌ preload request
- over-preloading: ✅ over-preloading ❌ overpreloading; over-prefetching
- under-preloading: ✅ under-preloading ❌ under-prefetching
- round trip: ✅ round trip ❌ waterfall; roundtrip
  - cap: ✅ cap ❌ budget; limit; expected round trips
- ongoing: ✅ ongoing; in-flight ❌ pending; in progress
- gate: ✅ gate; request gate; holds; releases ❌ network throttling; interceptor; blocks; pauses
- cold click: ✅ cold click ❌ first click; first interaction
- warm click: ✅ warm click ❌ second click
- long task: ✅ long task ❌ jank; blocks the main thread

### Browser

- modulepreload: ✅ modulepreload; `<link rel="modulepreload">`; modulepreloads ❌ link; `<link>`;
  preload link; preload tag; bundlepreload; links to
- `fetchpriority`: ✅ `fetchpriority`; fetch priority ❌ high priority; low priority

## qwikloader

- qwikloader: ✅ qwikloader; dispatches ❌ QwikLoader; Qwik loader; qwik-loader; event contract;
  fires; emits
  - event delegation: ✅ event delegation ❌ global listener; global events
  - `getQwikLoaderScript()`: ✅ `getQwikLoaderScript()` ❌ loader source; inline loader
- lifecycle events
  - `qinit`: ✅ `qinit`; `document:onQInit$` ❌ init event; `DOMContentLoaded`; on load
  - `qresume`: ✅ `qresume`; `document:onQResume$` ❌ resume event; hydrated
  - `qidle`: ✅ `qidle`; `document:onQIdle$` ❌ idle event; `requestIdleCallback()`; on idle
  - `qvisible`: ✅ `qvisible`; `onQVisible$` ❌ visible event; `IntersectionObserver`; in the viewport

## Insights

- `<Insights>`: ✅ `<Insights>` ❌ analytics script; tracking component
- `qwikInsights()`: ✅ `qwikInsights()`; Insights Vite plugin ❌ Insights plugin; analytics plugin

## Dev and errors

- Qwik error code: ✅ Qwik error code; throws ❌ error code; raises
- warning: ✅ warning; warns ❌ log; error

## Testing

- unit test: ✅ unit test ❌ unit spec
- spec test: ✅ spec test ❌ component test; integration test
  - `ssrRenderToDom()`: ✅ `ssrRenderToDom()` ❌ SSR mode; server test
  - `domRender()`: ✅ `domRender()` ❌ CSR mode; DOM mode
  - `trigger()`: ✅ `trigger()` ❌ `fireEvent()`; `dispatchEvent()`
  - `waitForDrain()`: ✅ `waitForDrain()` ❌ `flush()`; `nextTick()`
  - `expectDOM()`: ✅ `expectDOM()` ❌ HTML compare; `toMatchInlineSnapshot()`
  - `createDOM()`: ✅ `createDOM()` ❌ test DOM; `jsdom`
  - `createDocument()`: ✅ `createDocument()` ❌ mock document; `jsdom`
  - `ElementFixture`: ✅ `ElementFixture` ❌ test element; mock host
  - `emulateExecutionOfQwikFuncs()`: ✅ `emulateExecutionOfQwikFuncs()` ❌ run inline scripts
  - `vnode_fromJSX()`: ✅ `vnode_fromJSX()` ❌ JSX to vnode
  - `walkJSX()`: ✅ `walkJSX()` ❌ JSX traversal
- e2e test: ✅ e2e test; end-to-end test ❌ E2E spec; browser test
