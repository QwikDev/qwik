---
'@qwik.dev/core': patch
---

fix: a prop forwarded through a component now follows its parent's new signal. A derived signal over a render-local value, like `item={items[0]}`, no longer leaves `useComputed$` and derived props stale two components down. `_wrapProp` now wraps a var prop that holds a derived signal instead of returning that signal; a plain signal prop is still passed on as it is.
