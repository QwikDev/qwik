---
'@qwik.dev/core': patch
---

fix: a `useResource$` that is still loading no longer breaks the server render, and handlers read its current value after resume
