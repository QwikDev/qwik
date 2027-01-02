---
'@qwik.dev/router': patch
---

fix: say that an action still refetches loaders when strictLoaders is on, that an omitted invalidate forces every loader when strictLoaders is off, that a forced immutable loader refetches, and that a same-URL redirect leaves loaders unchanged only for a client submission
