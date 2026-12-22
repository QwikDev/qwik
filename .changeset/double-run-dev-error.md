---
'@qwik.dev/core': patch
---

fix: development now logs an error when a handler or a task runs twice because the code of a computed it reads hadn't loaded yet
