---
'@qwik.dev/router': patch
---

fix: a client navigation whose blocking `routeLoader$` gets no answer from the server now keeps the current page and sets `useLocation().error`, where the page used to show with the loader in its error state
