# Qwikify words

## Islands

- Qwik React: ✅ Qwik React; `@qwik.dev/react` ❌ qwik-react; `@builder.io/qwik-react`; React
  integration
  - `qwikReact()`: ✅ `qwikReact()` ❌ React plugin; `vite-plugin-qwik-react`
  - `@jsxImportSource react`: ✅ `@jsxImportSource react` ❌ pragma; JSX factory
- `qwikify$`: ✅ `qwikify$`; wraps ❌ qwikify; `qwikify()`; React wrapper; converts; qwikifies
  - `qwikifyQrl()`: ✅ `qwikifyQrl()` ❌ `qwikify$`; QRL form
  - `tagName`: ✅ `tagName` ❌ tag name
  - `eagerness`: ✅ `eagerness` ❌ hydration strategy; loading strategy; strategy; `client:` directive
    - `'load'`: ✅ `'load'` ❌ `client:load`; on load; eager
    - `'idle'`: ✅ `'idle'` ❌ `client:idle`; on idle
    - `'visible'`: ✅ `'visible'` ❌ `client:visible`; on visible; in the viewport
    - `'hover'`: ✅ `'hover'` ❌ `client:hover`; on hover
  - `event`: ✅ `event` ❌ `client:event`; DOM event
  - `clientOnly`: ✅ `clientOnly` ❌ `client:only`; client-only; no SSR
  - `QwikifyProps`: ✅ `QwikifyProps` ❌ `QwikifyOptions`; qwikify props
    - `client:` directive: ✅ `client:` directive ❌ hydration directive; client directive; hydration
      strategy; loading strategy; `eagerness`
      - `client:load`: ✅ `client:load` ❌ `'load'`; on load; eager
      - `client:idle`: ✅ `client:idle` ❌ `'idle'`; on idle
      - `client:visible`: ✅ `client:visible` ❌ `'visible'`; on visible; in the viewport
      - `client:hover`: ✅ `client:hover` ❌ `'hover'`; on hover
      - `client:event`: ✅ `client:event` ❌ `event`; DOM event
      - `client:signal`: ✅ `client:signal` ❌ hydration signal; custom strategy
      - `client:only`: ✅ `client:only` ❌ `clientOnly`; client-only; no SSR
    - `qwik:` directive: ✅ `qwik:` directive ❌ directive alias; `client:` directive
    - `host:` prop: ✅ `host:` prop ❌ `host:` listener; `host:` attribute
    - React event prop: ✅ React event prop ❌ React event; binding
    - `children`: ✅ `children` ❌ slot; slotted content
- React island: ✅ React island; island; renders ❌ qwikified component; React app; React application;
  partial hydration; mounts; shows
  - host element: ✅ host element; `<qwik-react>` ❌ wrapper element; wrapper
  - React tree: ✅ React tree ❌ React app

## React rendering

- React SSR: ✅ React SSR ❌ server render; server-side render
- React hydration: ✅ React hydration; React hydrates the island; `hydrateRoot()` ❌ hydration;
  hydrates; partial hydration; wakes up; becomes interactive; mounts
- React client render: ✅ React client render; `createRoot()`; renders ❌ hydrates; mounts; boots
- React re-render: ✅ React re-render; React re-renders the island ❌ update
- React unmount: ✅ React unmount; React unmounts the island; `root.unmount()` ❌ unmount; unmount
  callback

## Qwik inside React

- `reactify$`: ✅ `reactify$`; `reactify$` component; wraps ❌ reactified component; React wrapper;
  converts; reactifies
  - `reactifyQrl()`: ✅ `reactifyQrl()` ❌ `reactify$`; QRL form
- `q:container-island`: ✅ `q:container-island` ❌ container-island marker
