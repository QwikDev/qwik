---
'@qwik.dev/core': patch
'@qwik.dev/router': patch
---

fix: the visible page stays interactive, with its own location, loader data and forms, until the next page has rendered. Its task cleanups now run after the tasks of the next page.
