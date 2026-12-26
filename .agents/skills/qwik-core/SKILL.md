---
name: qwik-core
description: Use when modifying or reviewing Qwik core package code under packages/qwik, especially reactive primitives, signals, VNodes, cursor behavior, QRLs, optimizer-facing runtime behavior, or Qwik core tests.
---

# Qwik Core Development

## Fast Path

1. Identify the touched subsystem before editing: reactive primitives, VNode/client diffing, cursor, QRL/serialization, SSR, hooks, or tests.
2. Read the smallest relevant source and tests before making changes.
3. Find the invariant that must stay true across SSR, resume, client render, and serialization when
   the touched code crosses those boundaries.
4. After editing `packages/qwik/src/testing/`, run `pnpm build.core.dev` before testing Router
   consumers. Core tests resolve `@qwik.dev/core/testing` to source, but Router tests use the last
   build.

## When to Load Detailed Notes

Read `references/core-notes.md` only when the task involves:

- async signals, computed signals, polling, or signal invalidation;
- QRL creation, `$` transform behavior, or serialization issues;
- VNode, cursor, or DOM diff behavior;
- Qwik core tests that use `$()`, `retryOnPromise`, or private runtime state;
- an unfamiliar pattern in `packages/qwik/src/core`.

Do not load the reference for simple docs, package metadata, formatting, or unrelated monorepo work.

## Core Reminders

- Prefer existing Qwik runtime patterns over new abstractions.
- Keep state ownership explicit. For serialized or streamed data, update emit and consume paths
  together.
- Use `$`-suffixed functions and `$()` in tests when a QRL boundary is expected.
- Avoid manual QRL construction unless nearby code already does it for the same reason.
- Vitest does not check `expectTypeOf`, and `pnpm tsc.check` excludes `packages/qwik/src`. Prove type
  tests there with `pnpm exec tsc --noEmit -p packages/qwik/tsconfig.json`.
