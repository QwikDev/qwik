---
'@qwik.dev/router': minor
---

feat(router): declared rewrites. `rewriteRoutes` also takes `{ source, destination }` entries: `qwikRouter({ rewriteRoutes: [{ source, destination }] })` adds URLs whose route the URL alone decides to the route table that server and client share, so a client navigation to them never waits for `q-route.json`.

Apps whose rewrites are all declared can stop asking the server where a URL goes on client navigation (`q-route.json`) with `serverRewrites: false`.
