---
'@qwik.dev/core': patch
---

fix: with the TypeScript optimizer, a page using code from a minified library, such as `<Pending>` in a production build, could throw `ReferenceError: returntrue is not defined`
