---
'@qwik.dev/core': patch
---

fix: with the TypeScript optimizer, a component that imports `_capturesObj` no longer fails to build when one of its QRLs captures a variable
