---
'@qwik.dev/router': patch
---

fix: client navigation to a path that starts with `//` fetches route data, loaders and actions from the page's own origin instead of another host
