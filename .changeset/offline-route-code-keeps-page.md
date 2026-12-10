---
'@qwik.dev/router': patch
---

fix: offline, a client navigation to a page whose code is not downloaded yet now keeps the current page and sets `useLocation().error`, where the browser's error page used to replace the app
