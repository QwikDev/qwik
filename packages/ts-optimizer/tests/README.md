# Test Suite

## Overview

The optimizer has two types of tests:

1. **Unit tests** (`tests/optimizer/*.test.ts`) — test individual functions and behaviors
2. **Convergence tests** (`tests/optimizer/convergence.test.ts`) — compare our TS output against the SWC (Rust) optimizer's golden snapshots

## Snapshot Directories

### `../../optimizer/core/src/snapshots/` — The Source of Truth

The live snapshot files produced by the **Rust optimizer** test suite, read directly from the `@qwik.dev/optimizer` package (path exported as `SNAP_DIR` from `tests/rust-snapshots.ts`). These are in Rust's [insta](https://insta.rs/) snapshot format with YAML frontmatter.

Each snapshot contains:

- `==INPUT==` — the original Qwik source code
- Parent module output — the rewritten source with `$()` calls replaced by QRL references
- Segment modules — the extracted lazy-loadable closures with metadata (name, hash, origin, captures)
- `==DIAGNOSTICS==` — any warnings/errors (C02, C05, etc.)

**These are the target.** Because the tests read the Rust snapshots in place, any `pnpm test.rust.update` run immediately becomes the new convergence target — there is no vendored copy to refresh.

### `ts-output/` — What We Currently Produce

**Not committed to git** (gitignored). **Automatically regenerated** every time the convergence tests run. Each snapshot with an `==INPUT==` section gets transformed and written here (`relative_paths` has no input section). The convergence test compares against the Rust snapshots, not `ts-output/` — this directory is for human inspection only.

## How Convergence Tests Work

```
optimizer/core/src/snapshots/*.snap  →  parseSnapshot()  →  extract INPUT
                                                                  ↓
                                                             transformModule()
                                                                  ↓
                                                         compareAst(expected, actual)
```

1. Read a golden snapshot from the Rust snapshot directory
2. Parse it to extract the INPUT code and expected outputs
3. Look up per-snapshot options in `tests/optimizer/snapshot-options.ts`
4. Run `transformModule()` with those options
5. Compare actual vs expected using **AST comparison** (ignores formatting, compares structure)
6. Compare segment metadata (hash, origin, ctxName, captures) as exact matches

### Per-Snapshot Options

Most snapshots use defaults, but ~40 have custom options defined in `snapshot-options.ts`:

```typescript
// Default options
{
  transpileTs: false,
  transpileJsx: false,
  mode: 'lib',
  entryStrategy: { type: 'segment' },
  minify: 'simplify',
  filename: 'test.tsx',
  srcDir: '/user/qwik/src/',
}
```

Overrides handle cases like dev mode, inline entry strategy, TypeScript transpilation, custom filenames, etc.

## Running Tests

```bash
# Run convergence tests (main command — also regenerates ts-output/)
pnpm vitest convergence

# Run all tests
pnpm vitest run

# Print what differs in one snapshot (it passes even when they differ)
SNAP=example_1 pnpm vitest run tests/zz-debug-compare.test.ts --silent=false

# Run benchmarks (needs the Rust bindings, from `pnpm build.platform.copy` in the root of the repo)
BENCH=1 QWIK_HOME="$(git rev-parse --show-toplevel)" pnpm vitest run tests/benchmark/optimizer-benchmark.test.ts --no-file-parallelism
```

## Parity Gate

The convergence suite requires every Rust snapshot to match. Its summary reports divergence, then
fails when any parent module, segment, metadata record, diagnostic, or input differs.
