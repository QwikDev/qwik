---
'@qwik.dev/core': patch
---

fix: scope inlined executor scripts in IIFEs so minified `var` names cannot collide on `window`
