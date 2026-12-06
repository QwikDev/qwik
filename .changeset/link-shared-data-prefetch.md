---
'@qwik.dev/router': patch
---

fix: each `<Link>` no longer serializes its own copy of the route data prefetch handler, so pages with many links ship less state
