---
'@qwik.dev/router': patch
---

fix: reuse pending route checks and loader requests when a prefetched link is clicked. Data prefetching can run GET middleware before the click, so keep these handlers free of side effects.
