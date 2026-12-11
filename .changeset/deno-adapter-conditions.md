---
'@qwik.dev/router': patch
---

fix: the Deno adapter now builds the server with the `deno`, `webworker` and `worker` export conditions, so dependencies resolve to their Deno and worker builds
