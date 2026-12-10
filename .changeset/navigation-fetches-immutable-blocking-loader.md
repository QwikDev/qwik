---
'@qwik.dev/router': patch
---

fix: a client navigation now waits for a blocking `routeLoader$` with `cacheControl: 'immutable'` too, so its page no longer shows before the loader's value
