---
'@qwik.dev/router': patch
---

fix: a `document:onClick$` handler can prevent the router's handling of a same-page link, even when it was added after the page loaded
