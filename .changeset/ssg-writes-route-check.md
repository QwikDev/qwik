---
'@qwik.dev/router': patch
---

fix: static site generation writes a `q-route.json` beside each page, so a client navigation that asks where a URL routes to no longer gets a 404 on a static host
