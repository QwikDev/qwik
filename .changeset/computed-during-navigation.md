---
'@qwik.dev/core': patch
'@qwik.dev/router': patch
---

fix: keep computed values up to date during navigation without restarting pending requests when the next page appears. Discarded pages no longer restart their loaders.
