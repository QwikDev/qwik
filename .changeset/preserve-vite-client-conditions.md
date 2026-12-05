---
'@qwik.dev/core': patch
---

fix: Preserve Vite's default module resolution conditions in production client builds so dependencies with a `browser` export resolve to the browser entry.
