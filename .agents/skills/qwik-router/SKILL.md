---
name: qwik-router
description: Use when modifying or reviewing Qwik Router code under packages/qwik-router, including runtime routing, buildtime route generation, middleware, adapters, SSG, markdown/MDX handling, or router tests.
---

# Qwik Router Development

## Fast Path

1. Classify the touched router surface before editing: runtime, buildtime, middleware, adapter, SSG,
   markdown/MDX, or Vite integration.
2. Read the smallest source file plus the closest `*.unit.ts` or `*.spec.ts` file before changing
   behavior.
3. For middleware, loader, action, or navigation changes, trace handler ordering and shared state
   from request creation through response/client consumption before editing.

## Source Map

- Runtime: `packages/qwik-router/src/runtime/src/`
- Buildtime route generation: `packages/qwik-router/src/buildtime/`
- Vite integration: `packages/qwik-router/src/buildtime/vite/`
- Middleware: `packages/qwik-router/src/middleware/`
- Adapters: `packages/qwik-router/src/adapters/`
- SSG: `packages/qwik-router/src/ssg/`
- Router e2e tests: `e2e/qwik-e2e/tests/qwikrouter/`

## Quality Bar

- Keep middleware, loader, and action ordering explicit. Do not add broad fallbacks that hide which
  module owns a request.
- Add regression tests for the exact route shape or request mode that failed, such as index route,
  layout loader, page loader, redirect, action, or SPA navigation.
- When changing serialized route state or loader data, update both server output and client
  consumption in the same change.
- Preserve deprecated Qwik City compatibility only when current source still supports it, and keep
  compatibility warnings/tests intentional.
- The client build puts the router's runtime in one `qwik-router` chunk
  (`buildtime/vite/router-chunk.ts`), and a page with a `<Link>` fetches it at load. Keep out of that
  group what no navigation, form or action runs, and what brings a large dependency, as `server$`
  does with the serializer.
- Resolve conditions for a deployed bundle belong in `ssr.resolve.conditions` (or the target
  environment's `resolve.conditions`): Vite 8 never applies top-level `resolve.conditions` to
  non-client environments. An explicit conditions list replaces Vite's defaults for the target, so
  re-include them alongside adapter-specific ones like `deno`: `module`, `development|production`,
  and `browser` for a webworker target or `node` for a Node one.
