---
'@qwik.dev/router': minor
'@qwik.dev/core': minor
---

feat: the experimental `blockSSR` loader option is now `blocking`, and its feature flag is `streamedLoaders`. with the flag on, loaders stream by default and `blocking: true` makes one block.

to upgrade from `blockSSR`: replace `experimental: ['blockSSR']` with `['streamedLoaders']` and `blockSSR: true` with `blocking: true`, remove `blockSSR: false`, and add `blocking: true` to every other loader that guards the route, redirects, rewrites, sets a status, or writes headers or cookies.
