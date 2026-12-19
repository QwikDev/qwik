---
'@qwik.dev/mcp': minor
---

feat: qwikMcp now works with a vite dev server that serves https, and finds a vite server that listens on one network address. mcp tools also no longer report two dev servers after vite restarts, and stopping vite with ctrl+c or closing its terminal no longer leaves its mcp discovery file behind.
