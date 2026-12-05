---
'@qwik.dev/core': patch
---

fix: a click no longer runs a handler or task twice when it reads a computed whose code hasn't loaded yet, and the code a click can reach now loads in one round trip.
