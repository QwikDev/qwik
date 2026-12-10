---
'@qwik.dev/router': patch
---

fix: plugins, middleware and blocking `routeLoader$`s now answer before a client navigation shows its page, so a guard's redirect or error is no longer skipped and the previous page stays until then. A static site answers from a `q-route.json` written beside each page.
