---
'@qwik.dev/router': patch
---

fix: a `<Link>` that prefetches route data now also asks the server about the route ahead of the click, so on a route that sets `cacheControl()` the navigation that follows does not wait for that answer
