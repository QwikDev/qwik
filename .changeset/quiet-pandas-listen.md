---
'@qwik.dev/core': patch
---

fix: module-level constants reading an import no longer crash on load in production builds, because helpers imported only by a segment join the segment's group chunk instead of its entry chunk
