---
'@qwik.dev/router': patch
---

fix: navigating again while a page waits for its `routeLoader$` data, with another `<Link>` or the back button, no longer briefly shows that page without its data
