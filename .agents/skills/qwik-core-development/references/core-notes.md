# Qwik Core Notes

Use this reference only after loading `qwik-core-development` and only for core runtime work that
needs more detail than the skill body.

## Maintainer Bias

- Isolate the broken invariant before changing code.
- Keep protocol producers and consumers together.
- Add focused regression tests beside changed behavior.
- Preserve compatibility paths deliberately and test them.
- Avoid broad rewrites, unexplained fallbacks, and temporary debug code.

## Browser DOM Test Doubles

- Keep browser runtime semantics independent of incomplete test DOM behavior.
- When `@qwik.dev/dom` lacks an API used only by CSR tests, model that API in the test instead of
  adding a runtime compatibility branch. If production server code needs it, fix `@qwik.dev/dom`.

## Source Map

```text
packages/qwik/src/core/
  component/                 component setup and ownership
  dom/                       templates, effects, branches, content, slots, collections
  reactive/                  signals, computed values, stores, subscriptions
  runtime/                   owners, invoke contexts, scheduler, hooks, tasks
  shared/qrl/                QRL classes and helpers
  shared/serdes/             inflation (deserializer), root references, type ids
  tests/                     compiler-backed CSR and SSR behavior specs
packages/qwik/src/server/    target-native SSR runtime
packages/qwik/src/serializer/ the writer, shipped as `@qwik.dev/core/internal/serializer`
```

Do not restore removed VNode, cursor, legacy SSR-JSX, `reactive-primitives`, or `use/` pipelines.

## Computed Model

- `reactive/computed.ts` owns the single synchronous and asynchronous engine.
- A computed switches on `ComputedFlags.Async` when its compute function returns a promise.
- `AsyncSignal` is only a deprecated `Computed` adapter; `useAsync*`, `AsyncCtx`, and async option
  types remain compatibility aliases.
- New code uses `useComputed*`, `ComputedSignal`, `ComputeCtx`, and `ComputedOptions`.
- `ComputeCtx` provides `track`, `previous`, `info`, `cleanup`, and `abortSignal`.
- Compiler-backed async code uses the existing `_await` transform so dependency collection continues
  after an `await`; tests should exercise this through the existing compiler harness.
- Reading `.value`, `.pending`, or `.error` may start computation. During SSR, an unresolved compute
  propagates its promise through the established retry path.
- `AbortError` is cancellation, not a user-visible `.error`.
- Polling belongs in `usePoll` from `@qwik.dev/utils`, not the computed engine.
- `clientOnly` values are scheduled for eager resume and cannot be read during SSR without an
  initial value.

When changing computed behavior, inspect:

- `packages/qwik/src/core/reactive/computed.ts`
- `packages/qwik/src/core/reactive/computed-qrl.ts`
- `packages/qwik/src/core/reactive/public-api.ts`
- `packages/qwik/src/core/reactive/public-types.ts`
- `packages/qwik/src/core/reactive/async-signal.ts`
- `packages/qwik/src/serializer/serialize.ts`
- `packages/qwik/src/core/shared/serdes/allocate.ts`
- the closest computed or async signal unit/spec test

## Computed Invariants

- `.value`, `.pending`, and `.error` share the computed subscriber source and notify dependents when
  observable state changes.
- `invalidate(info)` records the latest info, marks the value dirty, aborts current work, and notifies
  subscribers.
- `invalidate(info)` keeps the cached value readable while recomputation is pending.
- `clear()` drops the cached value before invalidating, so readers wait for the replacement.
- Cleanup callbacks run before recomputation and when the subscriber is disposed.
- Serialization reads internal cached state and must not start computation.

## Serialization And Inflation

When core state changes its serialized representation:

1. Update serializer and allocator/inflater together.
2. Preserve existing wire IDs unless the protocol is intentionally versioned.
3. Encode serialized QRL root IDs as chunk-to-symbol-to-capture delta chains.
4. Add a round-trip test for writer and reader behavior.
5. Keep malformed-input handling fail-closed at the deserialization boundary.

Async computeds serialize as `TypeIds.AsyncSignal`; synchronous computeds serialize as
`TypeIds.ComputedSignal`. Selection uses `ComputedFlags.Async`, not class identity, so resumed and
deprecated-adapter instances follow the same protocol.

The serializer is its own bundle so browser apps only load it inside the segments that call it
(e.g. `server$`). Like `src/server/`, it takes stateful runtime values from `@qwik.dev/core` so
classes and flyweights keep one identity; only `serializer/qwik-copy.ts` (const enums,
identity-free helpers) and `serializer/qwik-types.ts` may import core through `../`. Core itself
may import serializer types only. `pnpm build.core` names any core module outside the server's
copyable directories that ends up in the serializer bundle, and `core/serializer-boundary.unit.ts`
fails when core statically reaches the serializer.

### Resolving QRLs During Inflation

Resolve a QRL in `inflate` when the restored value is later read through a **synchronous property
getter**: prop expression sources, and the compute QRL of computed/async/serializer signals when the
value is `NEEDS_COMPUTATION`. A getter cannot await a chunk, so an unresolved QRL makes
`readExpression` throw the import promise at a read that may sit outside any retry boundary.

Anything reached by *invoking* a QRL stays lazy — event handlers, tasks and SSR effect reads all run
inside `retryOnPromise`, which retries a synchronous throw and a rejected returned promise alike.
Never resolve QRLs generically at deserialization: handler QRLs arrive as props `statics`, so
resolving them would import handler chunks that may never run.

A resolved QRL also has its captures restored. Await `getCaptured()` in async consumers; synchronous
consumers must defer a pending result before using captures.

Test serialized capture IDs directly in a unit test, then verify the resumed browser path in e2e.
The Vitest harness has every chunk loaded, so `getFunctionOrResolve` alone does not prove cold resume.

### A Failed Download Must Not Fail Inflation

A chunk import can reject, for example with a 404 after a deploy. Inflation restores state; keep a
failed code download from rejecting it:

- Hand the restored subscriber back without its code. It then runs, fails where `handleError` holds
  a node, fires `qerror`, and loads again on the next change.
- A rejected inflation leaves the root's half-inflated shell in `allocatedSlots`. Every later read
  gets that shell back with no error and no import, so the binding is dead without a trace.
- Keep a rejected load cached in `LazySerialized`. The notify that follows a load resolves the lazy
  entries again, so a forgotten rejection loads in an endless loop.
- From an effect, throw the error itself to report it. A thrown promise that rejects ends as an
  uncaught error, not in `handleError`.

Verify in the `resume` project by wrapping the platform's `importSymbol` after the render, so the
failure enters at the real import.

### Promise Values Cross The Pipeline Boxed

Deserialization signals "still in flight" by being a thenable, so a deserialized `Promise` must
travel wrapped in `PromiseRoot` — `await`, `maybeThen` and `Promise.all` all flatten a bare one, and
a promise-returning accessor can never yield a promise as its value. Allocation is two-phase, so the
unboxed shell is still pending when `getRoot` awaits it: the result is a silent deadlock, not an
error.

Unwrap only where a value becomes user data — capture arrays, signal values, and the eager array
fill — and keep `PromiseRoot` inside `shared/serdes/`. Each unwrap needs a test that fails when it is
removed; mutation-check new ones by deleting the call and confirming a specific test goes red.

Prove promise behavior in the `resume` project. A green `csr` run means nothing here, because
deserialization never runs.

## Task Semantics (v3)

- `useTask$`/`useVisibleTask$` auto-track every reactive read in the body; there is no `track` in
  `TaskCtx`. A task that reads and writes the same store (`state.list.push(...)`, `state.log += x`)
  re-triggers itself and its peers forever — wrap such mutations in `untrack()`.
- The compiler drops `key` on components; remount patterns must use branch flips instead.
- SSR serializes a `VisibleTaskSubscription` (wire `Phase.VisibleTask`) owned by the active SSR
  scope; the qvisible/qinit attr captures reference it and `_visibleTask` only wakes it. Preserve
  nested owner scopes so resume keeps both cleanup lifetimes and scheduler phase ordering.
- `disposeOwner` tears down items in LIFO order so task cleanups can still read fresh values from
  earlier-registered computeds.

## Compiler And QRL Boundaries

- Across package boundaries, inspect core values through helpers exported from `@qwik.dev/core`;
  production builds mangle `$...$` properties inside core, so external packages cannot read them
  directly. Verify these integrations after a production build.
- Use `$`-suffixed APIs and `$()` when a QRL boundary is expected.
- Avoid manual QRL construction unless nearby tests already need it.
- If runtime behavior relies on optimizer output, inspect the transform and snapshot.
- For JSX or event behavior, keep compiler output, runtime ABI, and qwikloader aligned.
- Keep SSR content escaping at the value-to-output boundary: `renderSsrDynamicContent` escapes
  primitive values and invokes compiled JSX QRLs with the container context. `renderSsrContent`
  carries their already-lowered output; it must not escape that markup again. Share content ranges
  and ownership for stored JSX and dynamic slots.

## Focused Verification

Start with the narrowest applicable command:

```bash
pnpm vitest run packages/qwik/src/core/reactive/async-signal.unit.ts
pnpm vitest run packages/qwik/src/core/serdes.unit.ts
pnpm vitest run packages/qwik/src/core/tests/computed.spec.tsx
pnpm build.core.dev
pnpm api.update
```

Use e2e only for behavior that depends on a real browser, streaming, navigation, or fixture wiring.
If a production build removed declaration output, regenerate it with
`pnpm exec tsc -p tsconfig.dts.json --incremental false`; incremental caches can skip missing files.
Never use `pnpm test.unit` for agent verification in this repository.

In the `csr` project a `component$` compiles to a plain function. Use it as a JSX tag inside the
test; passed into a component factory it is a captured function and the capture check throws.

Measure the first-click size after `pnpm build.core`, and read it from
`e2e/qwik-e2e/tests/core-size.e2e.ts`: it counts only the files the click downloads. Summing every
file in the build folder counts chunks the click never fetches.
