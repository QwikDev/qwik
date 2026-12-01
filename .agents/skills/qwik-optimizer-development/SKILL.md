---
name: qwik-optimizer-development
description: Use when modifying or reviewing the v3 compiler under packages/compiler, Qwik optimizer under packages/optimizer, Rust transforms, WASM/NAPI bindings, or Vite/compiler integration.
---

# Qwik Optimizer Development

Use this skill for `packages/compiler/**`, `packages/optimizer/**`, and Vite/compiler integration.
Keep the repo-wide rules from `AGENTS.md` in force.

## Fast Path

1. Identify whether the change is Rust transform logic, snapshots, WASM bindings, NAPI bindings, or
   integration with the v3 compiler.
2. Read the closest transform source, fixture, snapshot, and runtime helper that consumes the emitted
   shape before editing.
3. Keep transform behavior deterministic: prefer explicit parser/AST cases and stable ordering over
   source-text heuristics.
4. Use Rust-focused verification first; use `pnpm build.rust` only when a full binding/WASM rebuild
   is required. It is the only build step that needs the Rust toolchain and `wasm-pack`.
5. If a runtime/core change is also involved, load `qwik-core-development` for that slice.

## Source Map

- V3 compiler analysis, linking, and emission: `packages/compiler/src/`
- Rust optimizer core: `packages/optimizer/core/src/`
- Rust fixtures: `packages/optimizer/core/src/fixtures/`
- Rust snapshots: `packages/optimizer/core/src/snapshots/`
- WASM bindings: `packages/optimizer/wasm/`
- NAPI bindings: `packages/optimizer/napi/`
- Optimizer package entry points: `packages/optimizer/src/`
- Vite/Rollup integration: `packages/qwik-vite/src/`

## Verification

Use the smallest command that covers the change:

```bash
pnpm lint.rust
pnpm test.rust
pnpm test.rust.update
pnpm build.rust
pnpm vitest run packages/qwik-vite/src/plugins/plugin.unit.ts
```

`pnpm test.rust` maps to `make test`, which runs Cargo tests for
`packages/optimizer/core/Cargo.toml`. Use `pnpm test.rust.update` only when snapshot updates are
intentional. V3 tests use `@qwik.dev/compiler` for component transformation; exercise Rust bindings
with a focused compatibility fixture after `pnpm build.rust`.

## V3 compiler and Vite integration

Compiler unit tests import source; Vite integration, browser builds and the core render specs (the
`csr`, `resume` and `ssr` projects) import the built compiler.
Run `pnpm build.compiler` before testing integration after compiler changes, then rebuild core for
browser verification. Rebuild compiler exports before `build.core.dev`: its declaration pass runs
before the compiler build. If declarations remain stale, rerun
`pnpm exec tsc -p tsconfig.dts.json --incremental false` before rebuilding core.

```bash
pnpm vitest run packages/compiler/src/tests/js-csr.unit.ts
pnpm build.compiler
pnpm build.core.dev
pnpm vitest run packages/qwik-vite/src/plugins/linked-build.unit.ts
```

`pnpm build.core.dev` bundles core into one file, so it hides what the per-module production build
does to an app's chunks. After changing `codeSplitting` groups, the manifest or core's import graph,
run `pnpm build.core` and then `e2e/qwik-e2e/tests/chunk-cycles.e2e.ts` with the router e2e suite.
Rolldown never offers its own runtime module to a `codeSplitting` group, so its helpers cannot be
pinned to a chunk; a group that merges a dynamic import's target into the importer's chunk makes that
chunk depend on wherever the helper lands.

Chunk grouping under `smart` is decided in the compiler (`planSegmentGroups` in
`packages/compiler/src/generate/entry-strategy.ts`), not in the plugin. Compiler unit tests only
see `segment.entry`; whether a click downloads a component shows up only in a build. After changing
what a client function imports or how a segment is classified, run
`packages/qwik-vite/src/plugins/rolldown.unit.ts` and `event-qrls.unit.ts` against a rebuilt
compiler, and count round trips with the preloader e2e suite (`pnpm test.e2e.preloader`).

Vitest's `fsModuleCache` replays cached modules without calling `transform` or `load`, and its key
ignores plugin options, so the `csr` and `resume` projects collide. Any module the plugin compiles
or serves from memory must make `isCompiledModule` (in `plugin.ts`) return true, which opts it out of
the cache through `configureVitest`. A cold run hides a miss: run the render projects twice and keep
`node_modules/.vitest-cache` between the runs.

## V3 local lifting

`packages/compiler/src/analyse/ast/lift-analysis.ts` decides before lowering which local functions
and components lift to their own segment; lowering asks `ctx.lifts` and never decides again.

- A new kind of segment boundary in lowering needs its mirror in `collectBoundaries`. Drift fails
  loudly (a `pipeline:` error or a `<subject> capturing "x"` refusal), so read such a failure as a
  missing mirror, not as an input to special-case.
- Code lowering never emits (children under `dangerouslySetInnerHTML`, a dropped `key`) goes into the
  walk's dropped set, or a read inside it lifts a local nothing rebinds.
- A function in a capture list never serializes: fix the rule, do not allow it. A shape no segment
  can hold is refused in the author's words, never captured.
- Lowering state on the context that a refused custom-hook setup registered must be reset in
  `lowerHooks`, or the authored fallback lowers against stale entries.
- A refusal in one component fails its whole module: before adding one, grep the render specs and
  e2e apps for the shape it refuses.
- A golden snapshot does not catch an undeclared name, a wrong import between segments or a dead
  rebind. Prove emitted code with `local-function-output.unit.ts` (it type-checks emitted modules
  across their imports, reports every unused declaration and runs emitted segments, for CSR and SSR
  both), and behavior across serialization with `core/tests/local-functions.spec.tsx` in the `resume`
  project.

## V2 TypeScript optimizer parity

The following workflow applies to v2 parity work in `packages/ts-optimizer`, not the v3 compiler.
To tell a TypeScript optimizer bug from a pre-existing failure:

1. `pnpm build.platform.copy` downloads the published Rust bindings (no toolchain needed).
2. Flip `tsOptimizer` to `false` in `vitest.config.ts`, rerun the failing file, flip it back.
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
4. Rebuild the bundle with `pnpm build --optimizer --dev` before rerunning core tests; vitest loads
   `packages/qwik/dist/ts-optimizer.mjs`, not the optimizer source.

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
pin classification with a `test_input!` snapshot.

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
- After touching `packages/optimizer/core/`, do not claim verification without Rust test/build
  evidence or a recorded blocker.
- If this skill becomes stale after source inspection, update it before finishing or record why
  guidance edits were out of scope.
