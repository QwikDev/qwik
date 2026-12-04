---
'@qwik.dev/core': patch
'@qwik.dev/router': patch
---

perf: core and the router start loading with the page's head, without waiting for its stylesheets. Core's most used handlers now load with core, with no request of their own.
