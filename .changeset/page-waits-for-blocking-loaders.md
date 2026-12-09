---
'@qwik.dev/router': patch
---

fix: a client navigation now keeps the previous page until the new page's blocking `routeLoader$`s have answered, so a loader's redirect no longer shows the page it redirects from and the page appears together with its title
