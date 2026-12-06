---
'@qwik.dev/core': patch
---

fix: migrate-v2 no longer makes an app with CommonJS `.js` files an ES module, which broke scripts such as a `postinstall`
