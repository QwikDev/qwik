---
'@qwik.dev/core': patch
---

fix: `document:on*` and `window:on*` handlers run after element handlers, respect `stoppropagation:`, and skip elements rendered during the event. Use `capture:{eventName}` or `{ capture: true }` to run them first.
