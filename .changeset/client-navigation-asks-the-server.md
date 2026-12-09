---
'@qwik.dev/router': patch
---

fix: plugins and middleware now run on every client navigation before the page shows, so a guard's redirect or error is no longer skipped on a `<Link>` click
