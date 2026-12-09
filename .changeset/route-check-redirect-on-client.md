---
'@qwik.dev/router': patch
---

fix: a middleware redirect on a route the client cannot match by itself, such as a dynamic route, is followed as a client navigation instead of a full page load
