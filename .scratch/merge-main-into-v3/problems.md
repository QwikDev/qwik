# Open problems from merging `main` into `v3` (2026-11-29)

Merge base `675e25687`, main tip `a8a969930` (439 commits, 107 PRs). v3 before the merge:
`39f210088`, 0 failing unit tests. After: `tsc.check`, `build.core` and `api.update` pass; 98 unit
tests failed at the merge (52 since the smart entry rule landed), all listed below; e2e chromium is 659 passed, 61 skipped, 3 failed (all in the new
`independent-render-commits.e2e.ts`). Not run: `test.e2e.preloader`, other browsers, `test.bench`.

## Not adopted from main

- **#9406 core as a Qwik library.** v3 keeps `handlers.mjs`, `extraSymbols`, `@qwik-handlers`, the
  `qwik-core` chunk group, `QwikManifest.core`, and the separate serializer and server builds. Its
  files (`core-hoisting.unit.ts`, `handler-qrls*`, `library-qrl*`, `optimizer-imports.ts`,
  `vnode-cleanup.ts`, `scripts/core-library-qrls.ts`) and auto-merged removals were reverted in
  `scripts/`, `qwik-vite`, `server/`, the e2e tests and the core notes. Also left on v3's side:
  `isPrebuiltLibrary` (no HMR or decorator probe for `.qwik.mjs` libraries) and the `'strict'`
  re-export facade of #9529, whose `!code.includes('export const ')` test would match every v3
  component segment.
- **#9430 `serializationStrategy: 'auto'`.** Reusing an already serialized value needs weak forward
  refs, which v3 removed in `f0cdd3ff2`. `SerializationStrategy` stays `'never' | 'always'`, loaders
  default to `never`, and main's router default, tests, e2e route and docs for `auto` were reverted.
- **#9580 `statePrewarm`, #9475 cursor scheduler, #9567 `useResource$`**: v3 has none of them.
- **#9624, #9499 (runtime), #9397**: the bug cannot occur on v3 (owners register a computed only
  with its creator; the root owner is disposed after every deferred range; the props proxy ignores
  deletes).

## Needs a v3 follow-up

- **Smart entry rule (#9477, #9480): done on 2026-12-01.** The compiler has main's rule
  (`planSegmentGroups` in `generate/entry-strategy.ts`), client functions print their value
  builders and value-only content holes instead of importing them, and a render part or lifted
  function joins whoever uses it. 52 unit tests failed then instead of 98. Left over: two style-hook
  tests in `rolldown.unit.ts` and four in `segment-chunking.unit.ts` expect a `useStyles$` /
  `useStylesScoped$` segment v3 never creates (adapt or drop: undecided).
- **Round trips after a cold click (preloader e2e, run in a worktree without the `streaming`
  fixture).** `single/*` fixtures take 2 (main: 1) and `tree/*` take 4 (main: 3). The extra one is
  `inflate.js`, which core imports on the first state read and nothing preloads. In `tree/*` each
  component level's `_entry_` chunk still loads in its own round trip.
- **`qerror` from core for a failed chunk download (#9591): done 2026-12-02.** Core fires it on
  every client path, also after resume; 41 unit tests fail now instead of 52. Differences from
  main: a task or component names the container element, a computed keeps the failed download as
  its `.error`, an unread computed loads nothing. Left over:
  - `error-handling.e2e.ts` runs again: 35 tests pass, the six `qerror` ones among them. Ten
    are `fixme`: the last-resort fallback, the `qErr(` swap script beside a `Pending`, an SSR
    error in an embedded container, an async error read through `.error`, the redacted SSR
    error in a prod build, two render-crash status checks, the two mid-stream click tests and
    the `key` on a `<Catch>` test. Its chunk-blocking patterns name v3 segment files by index,
    so they move when the fixture's QRL order changes.
  - A builder in a batch of bindings that returns a promise rejecting later has no node to report
    on; `Props` and `Event` builders have no failed-download test.
  - A resumed task whose chunk fails makes two requests per run.
  - `computed.ts` `loadSyncBody` ends with an extra `.then()` so the reader retries after the
    scheduler's wait ends. Without it `nested-levels.spec.tsx` loses a row written into a
    projection range not yet in the document (`dom/for/for.ts`): a bug the order hides.
- **Catch `reset`: done 2026-12-02.** `fallback$` gets `reset`, ported from the TSRX branch
  (`4a497a5dc`, `67c5e8ee3`). A projection is published unrendered only for a consumer disposed
  under a `<Catch>`. The first click now takes 26,734 B of 27,000. Left over:
  - A mid-stream click runs at once on v3 and `q:container` never becomes `resumed`; main queues
    the click. Undecided which the tests should expect.
  - Two loader tests need a reset that re-derives a fallback from serialized loader data.
  - A slot shown again after its `Pending` fallback was swapped out in the browser is not
    covered by any test; the spec harness never runs the swap scripts.
  - Seen once each under full e2e load, not diagnosed: `error-handling` "a real client throw
    inside the inner boundary" (the click was lost) and `core-size` (`ECONNRESET`).
- **Render commit ordering (#9475).** `independent-render-commits.spec.tsx` (6) and the e2e file
  (3): siblings are not updated in one flush, a replaced page never swaps in after its gate opens,
  a keyed reorder never lands.
- **Scoped styles on inline components (#9483).** A module-level function component does not get
  the scope class of the component rendering it. `use-styles-scoped.spec.tsx` (4). Bug or contract?
- **`pending.spec.tsx` (2, ssr).** #9631 fails with Q3 (a late segment serializes a local array
  holding a function), #9499 because the render rejects before the other segment settles. Both
  pass a promise as `<Pending>` children, which v3's types do not allow.
- **`preloader-test` app (#9408).** `track` calls were replaced by direct reads (`2daecc39b`).
  `fixtures/streaming/index.tsx` still uses `<SSRStream>` with a function as children, which v3
  does not have, so the app does not build and `pnpm test.e2e.preloader` cannot run from the main
  tree (`acceptance-sweep.unit.ts`, 2). Many suite tests pin main's exact round-trip counts or
  find core by its bundle origin (#9406); they need v3 values before the suite can gate anything.
- **Insights.** Main's new explorers assume a component body re-runs and use `track`;
  `SymbolSource` uses `useResource$`. Failing: `bundle-explorer.unit.tsx` (7),
  `visualization-explorer.unit.tsx` (13), `source-loading.unit.ts` (1). The two explorer tests need
  the csr render project to fail for the right reason. Many icon functions still take `(props, key)`.

## Decisions made while resolving (for review)

- Guidance follows main: no Ruler, hand-maintained `AGENTS.md` with v3's content, `CLAUDE.md`
  imports it, skills in `.agents/skills/`.
- Ported in full: the preloader and qwikloader series (#9496 fourth handler-attribute field,
  #9537 kinds, #9541, #9534, #9520, #9616), router hints and layout entries (#9515, #9517), #9538.
- The bundle graph marks the `handlers.js` chunk `-3` (other QRL); main has no handlers chunk.
- The import-error tag keeps v3's rule (any object or function) and does not record the symbol,
  since nothing on v3 reads it yet.
- `component.spec` "keeps const props on a captured props proxy after eager SSR resume" stays,
  although main deleted it with `statePrewarm`.
- Insights: `loadAppData` moved to `app-data.ts`, and `CloseIcon` lost its unused `key` parameter,
  so the v3 compiler accepts the modules their tests import.
- The 15 preloader-test fixtures and `.ruler/**` that main deleted are deleted.

# Open problems from merging `main` into `v3` (2026-11-05)

Merge base `f6c7d6a0b`, main tip `1351e1a7f`. Everything below was left as-is on purpose and needs
a v3 follow-up. Baseline for comparison: v3 `48b56e8a6` has 9 unit failures (7
`insights/.../symbol-tile/index.unit.ts`, 2 compiler acceptance sweep for `error-handling`
`onerror`/`rederive`).

## Tooling

- **vitest 5.0.5 (fixed).** It was pinned to 5.0.0 at first because the render projects were flaky
  on 5.0.4+. The cause was vitest's `fsModuleCache` replaying Qwik-compiled modules. Now
  `qwikVite` opts those modules out through `configureVitest`, and vitest is back on 5.0.5.
- **`pnpm api.update` (fixed).** It failed on `effect.unit.ts:219` (a `string` where
  `AttributeBindingKind` was expected) and, after `build.core.dev`, on the serializer entry, whose
  dev shim pointed `@qwik.dev/core/internal/serializer` back at its own sources.

## Router

- **`Link` `data-q-route` (fixed).** The attribute expression captured the matched route, whose
  loader functions can't be serialized, so 13 `|resume|` tests failed. The name is now computed in
  setup.
- **`Link` `data-navigating` (fixed).** The tests waited one tick, but a resumed handler loads
  `nav` lazily; they now use `vi.waitFor`.
- **`window._qRouterInitNavigate` (ported).** `goto` wraps its body in main's `startNavigation`
  closure and hands that to init-mode popstate; `issue9247: keeps Back while the init popstate
  handler is loading` passes. Its sibling `…while the navigation render is held` still fails:
  `#list li` stays empty after the held render.
- **v2 `track` in fixtures (fixed).** `issue9247`, `loader-redirect/list`, `visible-task-order`,
  `error-handling/inert` and `preloader-test/visible-task-dialog` now use v3 auto-tracking.
- **`visible-task-order` e2e (from main):** 3 cases fail (run after the tracked render, parallel
  chunk loads, not holding back renders); the fixture now renders, so these are v3 behaviour gaps.
- **Goto-driven navigation (ported).** Main's 2026-09-30 series (`5fbe367a0`, `315c9993a`,
  `6b40a1706`, `49f841a7e`, `7ab6f1904`) and `5ddb4578e` are in: the three router tasks are gone,
  `goto` loads, refreshes and commits the page, and the navigation promise waits for pending
  loaders. That last part is what keeps a repeated navigation a duplicate during a redirect.
- **Loader redirects (ported, `cf8f82404`).** All 19 `loader-redirect` e2e cases pass. The
  `ListValue` fixture reads `signal.value` in JSX: a v3 setup read is a one-time snapshot.
- **Flaky since the series (open).** `nav` "should restore scroll on back and forward
  navigations" fails ~1–2 in 10 under 2 workers (pre-series baseline: 20/20), and `loader-lifecycle`
  "redirects before a resumed shared loader has a client value" sometimes stays `navigating`.
- **`server$` serializer preload (open).** `server.e2e.ts` "preloads the serializer before the
  first server$ call" fails: v3 preloads only the startup bundles, so the RPC segment and the
  serializer load on the first click. The two sibling tests now find bundles through manifest
  symbols and chunk bodies instead of v2 segment file names.
- Unverified from the router merge: SSR eTag reuse in `route-loaders.ts` relies on `lastFetch.e`
  surviving serialization in the `useComputed$` closure. The `Form` submit lock relies on core
  running and awaiting handlers in order.

## Core: main regression tests kept but failing on v3

These were ported to v3's `testRenderer` harness unchanged in what they assert. They fail because
v3 lacks main's v2 fixes.

- `core/tests/component.spec.tsx` (csr 7, resume 6): `preserves state and prop bindings when
  props add/change/remove/same`, `should render a deep prop in a child that can rerender`,
  `should rerender a child whose prop reads deep into an object holding a function`, `should
  rerender a module-scope child when its var props become empty`, `should render a component
  stored under two store keys after resume`.
- `core/tests/loops.spec.tsx` (csr 5, resume 4): `should capture the reassigned value of a local in
  loop handlers`, `should preserve assigned captures through callbacks passed to helpers`, `should
  preserve captures across repeated helper calls and branches`, `should preserve captures assigned
  by array and object patterns`, `should render loop handlers from functions declared after the
  return`.
- `core/tests/use-on.spec.tsx` (csr 2, resume 2): `should not add useOn handlers twice to a JSX
  node reused across renders`, `should keep re-rendering a reused JSX node that only has useOn
  handlers`. Main's test called `useIncrement(b)` inside JSX, which v3 rejects (and main's
  `use-method-usage` lint rule flags), so it was renamed to `createIncrement`.
- `core/tests/projection.spec.tsx` (resume 1): `should render nested Slots in the owner of default
  content`.

## qwik-vite: smart-strategy tests for v2 optimizers

Main's smart-mode chunking (`0452ebe43`, `37337d819`, `759884ecd`, `42a901d36`) lives in the Rust
and TS optimizers. v3 transforms with `@qwik.dev/compiler`, so these tests fail: `event-qrls.unit.ts`
(32), `rolldown.unit.ts` "smart/component separates client-only code" (16), `plugin.unit.ts`
"smart preserves optimizer entries and SSR stripping inside custom hooks" (4). `plugin.ts` keeps
main's `isSmartClientOnly` grouping, which classifies v3 segments with the ts-optimizer predicate
`isStrippedSegment`. Check whether that holds for compiler segments.

## Docs

- `packages/docs/scripts/build-search-index.unit.ts` expects `/api/qwik/#usesignal-variable`.
  v3's API docs list `useSignal` as a function.

## Decisions made while resolving (for review)

- The serializer now ships as `@qwik.dev/core/internal/serializer` on v3 too. It takes stateful
  runtime from `@qwik.dev/core` (v3's server convention), not `@qwik.dev/core/internal`. Core
  imports serializer types through the subpath specifier so `core.d.ts` does not inline its own
  copy of `SerializationJournal`.
- `isCopyableCorePath` again allows `version` (for `qwikSymbol`), shared by the server and the
  serializer bundles.
- The BigInt payload limit is error `Q40` on v3, because v3 already uses `Q39` (main uses `Q41`).
- `_waitOn` is a core setup call the compiler treats like `useTask$` (`blocksRender`), so the
  render waits without a serialized task. The compiler now also reads `@qwik.dev/core/internal`
  as a core source; a core call authored from it keeps its own import.
- The router lib build sets `minifyInternalExports: false`. A chunk export mangled to `$` was read
  as a QRL marker by linked builds, which emitted `import { Qrl }`.
- v2-only files from main were dropped: q:template handling in `qwikloader.ts` and its behaviour
  test, `core/ssr/ssr-render-slot.ts`, `core/control-flow/pending-utils.unit.ts`,
  `core/tests/async-not-ready.spec.tsx`, and main's `qrl.unit.ts` sync-QRL test, which builds sync
  QRLs the v2 way.
