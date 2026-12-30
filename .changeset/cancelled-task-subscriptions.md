---
'@qwik.dev/core': patch
---

fix: a task that is still running or due to run when its component goes away no longer stays subscribed, and its `cleanup()` is called.
