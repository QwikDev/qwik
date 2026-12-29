---
'@qwik.dev/router': patch
---

fix: preserve original casing for static route paths in SSG output. Prerendered pages in mixed-case directories are no longer written to their lowercase URLs.
