---
'@qwik.dev/core': minor
'@qwik.dev/router': patch
---

feat: core and the router start loading with the page's head, without waiting for its stylesheets, and core's handlers load with core. A Vite plugin can link its own chunks the same way with `registerEagerModules`.
