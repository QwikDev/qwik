---
'@qwik.dev/router': patch
---

fix: plugins and middleware now also run on a back or forward navigation before the page shows, so going back to a guarded page after signing out no longer shows it
