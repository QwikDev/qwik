---
'@qwik.dev/router': patch
---

fix: preserve browser history when a navigation fails or `usePreventNavigate$` blocks it, even if another navigation finishes during confirmation.
