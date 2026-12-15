---
'@qwik.dev/router': patch
---

fix: preserve browser history across external redirects, failed navigations and overlapping `usePreventNavigate$` checks. Submitting a form cancels navigation awaiting confirmation.
