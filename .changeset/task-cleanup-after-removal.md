---
'@qwik.dev/core': patch
---

fix: a task whose async `cleanup()` still runs when its component goes away no longer runs again.
