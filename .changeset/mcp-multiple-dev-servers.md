---
'@qwik.dev/mcp': minor
---

feat: mcp tools work with several vite dev servers in one project. page tools reach the server holding their page, and list_routes takes devUrl to choose a server.

fix: mcp tools no longer send calls to a process that took over the port of a vite server that exited.
