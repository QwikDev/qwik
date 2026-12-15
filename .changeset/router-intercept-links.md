---
'@qwik.dev/router': minor
---

feat: `<RouterOutlet interceptLinks />` navigates plain same-origin `<a>` links on the client, like `<Link>`, instead of reloading the page, prefetches them and marks links to the current page with `aria-current="page"`
