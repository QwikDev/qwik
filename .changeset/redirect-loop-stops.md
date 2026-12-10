---
'@qwik.dev/router': patch
---

fix: a redirect loop on a client navigation now stops after 20 redirects and reports `Too many redirects` in `useLocation().error`, where it used to ask the server without end
