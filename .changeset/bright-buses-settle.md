---
'@qwik.dev/core': patch
---

fix: async `useComputed$` no longer loses a retried value when an error subscriber reads `.value` during settle
