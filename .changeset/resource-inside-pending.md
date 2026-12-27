---
'@qwik.dev/core': patch
---

fix: a `<Resource>` inside a `<Pending>` now throws an error in dev that says to use an async `useComputed$` instead
