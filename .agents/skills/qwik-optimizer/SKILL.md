---
name: qwik-optimizer
description: Use when modifying or reviewing either Qwik optimizer, the TypeScript one under packages/ts-optimizer or the Rust one under packages/optimizer, including WASM/NAPI bindings, optimizer snapshots, the convergence suite, or optimizer-facing runtime behavior.
---

# Qwik Optimizer Development

## Which Optimizer

Both optimizers must emit the same output.

- **TypeScript, in `packages/ts-optimizer`:** builds this repo and runs its unit tests and most of its
  e2e suites.
- **Rust, in `packages/optimizer`:** still matters for three reasons.
  - Published apps use it unless they set `tsOptimizer: true`, so a bug fixed only in TypeScript still
    reaches users.
  - The TypeScript convergence suite compares its output with the Rust snapshots.
  - CI runs e2e suites on both, with `QWIK_OPTIMIZER=rust` or `ts`, which overrides `tsOptimizer`.

So put a behavior change in both, and pin it with one Rust snapshot. When only one optimizer is wrong,
fix that one, and add the snapshot if none covers the case.

## Fast Path

1. Identify which optimizer is wrong, and whether the change is transform logic, snapshots, WASM
   bindings, NAPI bindings, or the Vite integration.
2. Read the closest source, fixture, snapshot, and runtime helper that consumes the emitted shape
   before editing.
3. Keep transform behavior deterministic: prefer explicit parser/AST cases and stable ordering over
   source-text heuristics.
4. Run the tests of the optimizer you changed first; use `pnpm build.rust` only when a full
   binding/WASM rebuild is required.

## Source Map

- TypeScript optimizer: `packages/ts-optimizer/src/`. `transformModule` in
  `optimizer/transform/index.ts` runs the phases, listed under How it works in the package's
  `README.md`.
- TypeScript tests: `packages/ts-optimizer/tests/`, which mirrors `src/`
- Convergence suite: `packages/ts-optimizer/tests/optimizer/convergence.test.ts`, with the options of
  each snapshot in `snapshot-options.ts` beside it
- Rust optimizer core: `packages/optimizer/core/src/`
- Rust fixtures: `packages/optimizer/core/src/fixtures/`
- Rust snapshots: `packages/optimizer/core/src/snapshots/`
- WASM bindings: `packages/optimizer/wasm/`
- NAPI bindings: `packages/optimizer/napi/`
- Optimizer package entry points: `packages/optimizer/src/`
- Vite/Rollup integration: `packages/qwik-vite/src/`

## Verification

Use the smallest command that covers the change.

### TypeScript optimizer

Run these in `packages/ts-optimizer`. They read the TypeScript sources and the Rust snapshots in place,
so they need no build and no Rust toolchain:

```bash
pnpm vitest run tests/optimizer/convergence.test.ts
pnpm vitest run tests/optimizer/jsx
pnpm test
pnpm typecheck
SNAP=example_1 pnpm vitest run tests/zz-debug-compare.test.ts --silent=false
```

- **Run them yourself.** The root Vitest config only collects `*.unit.*` and `*.spec.*` files, so
  neither `pnpm test.unit` nor CI runs these `*.test.ts` files. When one fails, check whether it also
  fails on `main`.
- **`SNAP`** takes a snapshot name without `qwik_core__test__`, and prints the expected and actual code
  of each module that differs. It passes even when they differ.

Then rebuild the bundle that the core specs load, and run the closest one from the repo root:

```bash
pnpm build --optimizer --dev
pnpm vitest run packages/qwik/src/core/tests/use-task.spec.tsx
```

### Rust optimizer

```bash
pnpm lint.rust
pnpm test.rust
pnpm test.rust.update
pnpm build --optimizer --platform-binding --dev
pnpm build.rust
```

- **`pnpm test.rust.update`** also changes what the convergence suite expects, so run that suite after
  it.
- **To run a spec on the Rust optimizer,** rebuild the native binding with the `--platform-binding`
  command above, which skips WASM, then run the spec with `QWIK_OPTIMIZER=rust`. CI runs core specs on
  the TypeScript optimizer only.

### Vite integration

```bash
pnpm vitest run packages/qwik-vite/src/plugins/plugin.unit.ts
```

It needs the native Rust binding, from the command above or from `pnpm build.platform.copy`.

## Baselining a TypeScript optimizer failure

A parity bug shows up as a failing core test rather than a snapshot diff. To tell a TS-only bug from a pre-existing failure:

1. `pnpm build.platform.copy` downloads the published Rust bindings (no toolchain needed).
2. Rerun the failing file with `QWIK_OPTIMIZER=rust`.
3. Transform the failing source with both `createOptimizer`s (`packages/optimizer/dist/index.mjs`
   and `packages/qwik/dist/ts-optimizer.mjs`) using the plugin's options (server: `hoist`,
   `minify: 'simplify'`, plus the client `stripCtxName`/`stripExports` and server
   `stripEventHandlers` lists from `packages/qwik-vite/src/plugins/plugin.ts`) and diff the
   outputs; without the strip options a diff can look identical while the real build differs.
   Call sites (`.w([captures])`, `q:p`, stripped `q_qrl_*` sentinels) diverge more often than
   segment bodies.
   When an e2e app misbehaves, baseline the app build too, not only the router library: the dev
   server compiles the fixture apps with whichever optimizer its `qwikVite()` call selects.
   Compare `segment.entry` per display name as well, in `mode: 'prod'`: a grouping gap shows up
   only as a different bundle count in the app's `q-manifest.json`, never as a failing test.
   The router SSG snapshot e2e runs on both optimizers in CI, so any output difference between
   them fails there; keep it that way instead of skipping one leg.
4. Rebuild the bundle with `pnpm build --optimizer --dev` before rerunning core tests.

## TypeScript-only syntax

Every pass after `stripTypeScript` parses its input as `.js`, and oxc drops syntax that only parses
as TypeScript (parameter decorators) from those ASTs, so what it references looks unused and gets
DCE'd. Lower such syntax inside `stripTypeScript` itself, threading the option to every call site
(see `decorator`); lowering later in the Vite plugin is too late. Segments are served as `.js`, so
Vite's own `vite:oxc` pass never touches them.

JSX analysis still runs on the TypeScript AST, while Rust strips types first. So any helper that
walks a member chain (signal and store detection, capture roots) must look through `!`, `as` and
`satisfies` (`peelExpressionWrappers` in `jsx/signal-analysis.ts`), or a chain read through one,
like `(store.error as Error).message`, stays static instead of becoming an `_fnSignal`.

## Moving module-level declarations

The TS optimizer moves a declaration into the one segment that uses it, but always moves its whole
statement. So a statement declaring several bindings (destructuring, or `const a = …, b = …`, which
minifiers produce everywhere) moves only when every binding goes to that segment; otherwise it stays
and the segment imports `_auto_` re-exports. Rust instead splits the declarators, so prebuilt
minified libraries such as core move more helpers into segments under Rust.

## JSX tag names

Rust transpiles JSX before its Qwik transform, so SWC's rule decides what a tag is: only a tag
starting with `[a-z]` is an intrinsic element, while `<Foo>`, `<_Foo>` and the object of
`<ui.Home>` read bindings. In the TypeScript optimizer, ask oxc-walker's `isReferenceIdentifier`
(or `isNonReferenceIdentifier`) whether a `JSXIdentifier` reads a binding, and `isHtmlElement`
whether a tag is intrinsic.

A pass that rewrites reads of a binding must rewrite its JSX tag reads too. A tag holds only a
member chain, so a read with a default, a quoted key or a conditional waits for the JSX transform:
return it as `DeferredTagReads` and apply `resolveDeferredTagReads` (`rewrite/raw-props.ts`) after it.

## Const prop bag

The runtime trusts a const prop to stay the same for the component's lifetime: reads never
subscribe, `_wrapProp` returns const values unwrapped, and SSR skips serializing all-const props.
If one changes anyway, the child only re-renders and its `useComputed$`/`useTask$` readers go stale.
So either optimizer may put a prop, including a `_fnSignal`/`_wrapProp` wrapper, in the const bag
only when every local it reads survives re-renders: imports, `const` bindings with a static
initializer (`use*`, `*$`, `*Qrl` calls), or params. Render-computed locals and `_restProps` copies
are recreated per render and belong in the var bag. Unit specs pass on the TS optimizer alone, so
pin classification with a `test_input!` snapshot and check the runtime with `QWIK_OPTIMIZER=rust`.

## Worker pool changes

The transform worker pool (`packages/ts-optimizer/src/worker-pool.ts`) never starts real workers
under vitest: the worker entry cannot resolve the `.js`-suffixed imports of the TypeScript sources,
so pool tests silently fall back to in-process transforms. Verify worker behaviour against the
built bundle instead: `pnpm build --optimizer`, then a Node script that imports
`packages/qwik/dist/ts-optimizer.mjs`, runs a few transforms, and reads `VmData` from
`/proc/self/status` before spawning a child process. fork() fails with ENOMEM when one mapping
exceeds RAM plus swap, and the raw-transfer buffers of several threads in one process coalesce into
one mapping (three workers made an 18 GB mapping on a 16 GB host), so keep raw-transfer parsing
and other multi-gigabyte reservations out of the workers. `QWIK_TS_OPTIMIZER_RAW_TRANSFER=0` turns
raw transfer off in the host as well when a spawn still fails with ENOMEM.

## Generated Binding Names

Both optimizers invent bindings (`_rawProps`, `_defaultValue`, the `use*` destructure flattening).
Neither gets a scope-correct rename for free, so name uniqueness is the transform's job:

- Rust: `private_ident!` plus swc hygiene is not enough once a binding is captured by an extracted
  segment. Hygiene commits one name per `SyntaxContext` in source order, and segments lifted to
  module scope are sibling scopes that each keep the base name — the enclosing component scope then
  carries a duplicate declaration hygiene never revisits. Number generated names at creation.
- TypeScript: there is no hygiene pass at all, and the rewrite matches identifiers by name. Number
  every generated binding, skip names inside destructuring patterns, and resolve references through
  oxc-walker's `ScopeTracker` (`collectShadowedIdentifierStarts` in `rewrite/props-field-rewrite.ts`)
  so names re-bound in a nested scope keep their declaration. Do not bail out of the rewrite on
  shadowing — Rust still consolidates, and the snapshot diverges. Match captures to prop fields
  and imports by binding (`isShadowedBinding`), never by name.
- Props objects (`_rawProps`) follow Rust hygiene: each takes the lowest `_rawProps{n}` not held by
  a props object bound beside it, in emission order. A segment file is its own module; inline `.s()`
  bodies share one, so never hardcode a suffix — go through `rawPropsBindingNames`.

Pin cross-optimizer behavior with a Rust `test_input!` snapshot registered in
`packages/ts-optimizer/tests/optimizer/snapshot-options.ts`, not with string asserts in a TS test:
only the convergence suite catches parity drift. Its mismatches fail in the final
`convergence summary` test, so a `-t` filter that skips it reports a false pass.

## Hard Rules

- Do not hand-edit generated optimizer build output in `dist/`, `lib/`, or `target/`.
- Do not update snapshots without understanding the transform behavior change.
- Add or update a transform fixture/snapshot for every optimizer behavior change, including negative
  cases where the transform must not run.
- Keep optimizer output and runtime JSX/QRL/loader semantics in sync. If a transform changes an
  emitted attribute, import, segment, or capture shape, inspect the runtime consumer too.
- After touching either optimizer, do not claim verification without evidence from its own tests or a
  recorded blocker.
