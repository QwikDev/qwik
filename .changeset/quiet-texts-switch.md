---
'@qwik.dev/core': patch
---

fix: signal text in JSX no longer keeps old subscriptions after a rerender, which could show the value of a signal it stopped reading
