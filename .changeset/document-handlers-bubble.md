---
'@qwik.dev/core': patch
---

fix: `document:on*` and `window:on*` handlers run after element handlers, respect `stoppropagation:`, and no longer get the click that rendered them. Add `capture:<event>` to keep running them first.
