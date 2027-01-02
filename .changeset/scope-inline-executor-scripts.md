---
'@qwik.dev/core': patch
---

fix: prevent inline SSR scripts for backpatching, out-of-order `<Pending>` reveals, and error swaps from overwriting each other's variables on `window`
