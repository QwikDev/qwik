---
'@qwik.dev/router': patch
---

fix: submit forms to the current route, including rewritten pages, while the next route loads. Keep `isNavigating` set during submission and discard stale prefetches.
