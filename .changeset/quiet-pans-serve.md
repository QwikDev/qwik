---
'@qwik.dev/router': patch
---

fix: the Bun and Deno middleware now use `ORIGIN` / `getOrigin` for the CSRF origin check and `url.origin`, as the Node middleware does
