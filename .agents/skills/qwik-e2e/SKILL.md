---
name: qwik-e2e
description: Use when creating, modifying, debugging, or running Qwik Playwright e2e tests under e2e/, including router, adapters, docs, CLI, and React integration suites.
---

# Qwik E2E Verification

## Commands

```bash
pnpm playwright test <file> --config e2e/<suite>/playwright.config.ts <browser>
```

| Suite            | Covers                                                                                                      | Browser              | Build first                                                                                             | Port |
| ---------------- | ----------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------- | ---- |
| `qwik-e2e`       | Core, and the Router in `tests/qwikrouter/`                                                                 | `--browser=chromium` | `pnpm build.core.dev`                                                                                   | 3301 |
| `adapters-e2e`   | The Express adapter; Bun and Deno have their own `playwright.bun.config.ts` and `playwright.deno.config.ts` | `--project=chromium` | `pnpm build.core.dev`                                                                                   | 3000 |
| `qwik-react-e2e` | Qwik React                                                                                                  | `--project=chromium` | `pnpm build.full`                                                                                       | 3000 |
| `docs-e2e`       | The docs site                                                                                               | `--project=chromium` | `pnpm build.full`. With `CI=1`, which `docs-ssg` and `long-tasks` need, also `pnpm build.packages.docs` | 3000 |
| `preloader-e2e`  | What the preloader fetches, and when                                                                        |                      | `pnpm build.core`                                                                                       | 4318 |
| `qwik-cli-e2e`   | The starters, and the CLI that creates them                                                                 | see CLI e2e below    | `pnpm build.full`                                                                                       |      |

- **Check that nothing listens on the suite's port first.** Playwright reuses a server left over from an
  earlier run, which serves the old bundles, so a test can pass here and fail in CI. Stop that server only if
  you started it, otherwise ask the user.
- **A test that only fails sometimes,** or a race to look for: load the `qwik-flaky-tests` skill.

## Writing A Test

New Router tests go in one file per problem, as the Grouping section of the `qwik-test-coverage` skill
says. First look for tests of the same problem in the older files, such as `nav.e2e.ts`,
`loaders.e2e.ts` and `actions.e2e.ts`. Create the file when it's missing, and add a problem when a
test fits none of these:

| File              | What the end-user would say if a test failed    |
| ----------------- | ----------------------------------------------- |
| `navigation`      | "I clicked, and the wrong page showed, or none" |
| `history`         | "Back took me to the wrong place"               |
| `unsaved-changes` | "I left the page and lost what I typed"         |
| `prefetching`     | "Links are slow, even after I hover them"       |
| `data-fetching`   | "The data is old, missing or slow"              |
| `forms`           | "I submitted my form, and it went wrong"        |

- **Before the first click,** `await waitForQwikloader(page)` from `e2e/qwik-e2e/tests/e2e-helpers.ts`. The
  HTML can show before the qwikloader listens, and neither `commit` nor `load` waits for it. WebKit can starve
  `page.waitForFunction` while a stream is held.
- **After a lazy handler,** wait for something that only its result shows. A finished click doesn't prove that
  the handler ran.
- **An app whose folder name contains `.prod`** runs in production mode. Put what only holds in production
  there: the other apps must pass on both `build.core.dev` and `build.core`.
- **`/<app>/q-manifest.json`** only exists once a test has opened a page of that app, since the server builds
  an app on its first request.
- **To test the HTTP cache,** open a new `launchPersistentContext()` profile per test and remove it once the
  context is closed: WebKit's default context has no disk cache. Don't route requests in these tests, since
  Playwright turns off the HTTP cache when it intercepts them.

## CLI e2e

It creates apps from the starters and runs their own `npm run dev` and `build` scripts, so it's the only suite
that tests a real starter's dev server and builds:

```bash
CI=1 pnpm --filter qwik-cli-e2e exec vitest run --config=vite.config.ts tests/external-library.spec.ts
```

- **`CI=1`** creates the apps inside the workspace, where pnpm's `allowBuilds` lets `sharp` build. In `/tmp`,
  the install fails with `ERR_PNPM_IGNORED_BUILDS`.
- **Run `pnpm build.cli` again after you edit `starters/`,** or the suite tests the previous starters. Run
  `pnpm build.platform.copy` when `packages/optimizer/bindings` is missing.
- **Pass `NODE_ENV` through `runCommandUntil`** when a test depends on the build mode: the commands inherit
  Vitest's `NODE_ENV=test`, which Vite treats as a development build.

## Preloader e2e

`e2e/preloader-e2e` checks JS streaming against a production build of
`e2e/qwik-e2e/apps/preloader-test`, with the app's own vite config, served by `vite preview` over
HTTPS (HTTP/2).

- Write test titles with the words defined in `e2e/preloader-e2e/README.md` (round trip, cap, cold
  click, warm click); prefix tests of the gate itself with `gate:`.
- Count round trips with the request gate in `utils/gate.ts`. It holds responses, so the count is
  exact on localhost, where timing would show no waterfall.
- Fixtures come from the app's `scripts/generate.ts` (`pnpm -C e2e/qwik-e2e/apps/preloader-test generate`). Edit the script,
  not the generated files.
- Every cold click expects exactly 2 round trips, and a warm click none. `ROUND_TRIPS_ON_MAIN` in
  `utils/fixtures.ts` lists the cold clicks that main does differently, each with a reason; a fix fails
  the test until its entry is updated. Each click's chunks are attached to the report.
- A chain of visible tasks starts from the visible task, not from a click: its fixture has no
  trigger and sits a screen below the fold, and the test scrolls it into view
  (`startsWhenVisible`).
- Run it on `pnpm build.core`, as CI does: `build.core.dev` splits core into other chunks, which changes the
  counts.

## SSG snapshot suite

`e2e/qwik-e2e/tests/qwikrouter/ssg-snapshot.e2e.ts` checks two things in the built
`qwikrouter-ssg-snapshot` app:

- **The serialized output,** against `expected.state.txt` and `expected.ssg.html`. After a change you meant to
  make, or a rebase that conflicts in them, run `pnpm build.core`, write both again with
  `pnpm test.e2e.router.ssg.update`, then check them with `pnpm test.e2e.router.ssg`.
- **The Brotli sizes,** against `CORE_BROTLI_BUDGET`, `PRELOADER_BROTLI_BUDGET` and
  `QWIKLOADER_BROTLI_BUDGET` in that file. Measure on `pnpm build.core`: `build.core.dev` doesn't minify core,
  which puts it about 4% over. When you meant to add the code, raise the constant by hand: the update command
  leaves it alone, so that command can also fail after it wrote the output.
