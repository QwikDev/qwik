---
'@qwik.dev/core': patch
---

fix(core): serialize a never-read source-free wrapped signal as its value, so a deep prop over an object holding functions no longer throws Q34 in production builds
