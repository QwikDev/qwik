---
'@qwik.dev/core': patch
---

fix: migrate-v2 writes the pnpm overrides to `pnpm-workspace.yaml` from pnpm 10.6, as pnpm 11 and later no longer read them from `package.json`
