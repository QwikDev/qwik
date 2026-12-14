---
'@qwik.dev/router': minor
---

feat(router): declared rewrites. `rewriteRoutes` also takes `{ source, destination }` entries: `qwikRouter({ rewriteRoutes: [{ source, destination }] })` adds URLs whose route the URL alone decides to the route table that server and client share, so a client navigation to them never waits for `q-route.json`.

Asking the server where a middleware `rewrite()` goes on client navigation (`q-route.json`) is now opt-in: set `serverRewrites: true` in the plugin options. Without it, a client navigation to a route that has no component (an `onGet` that redirects) does a full page load.
