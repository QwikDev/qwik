---
'@qwik.dev/router': minor
---

feat(router): declared rewrites. `rewriteRoutes` also takes `{ source, destination }` entries: `qwikRouter({ rewriteRoutes: [{ source, destination }] })` adds URLs whose route the URL alone decides to the route table that server and client share, so a client navigation to them never waits for `q-route.json`. A loader request that the server answers with 404 now does a full page load.
