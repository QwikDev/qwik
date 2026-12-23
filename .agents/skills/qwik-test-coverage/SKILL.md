---
name: qwik-test-coverage
description: Use when planning, writing, naming, grouping or reviewing tests in the Qwik repo, including picking a test's level, covering a feature's UX and DX flows, and writing describe and test titles.
---

# Qwik Test Coverage

Use this skill to decide what to test, at which level, and how to name and group the tests.
`AGENTS.md` keeps the test-first workflow, `qwik-plan` keeps the test-tree notation (`✓ + ~ -`), and
`qwik-e2e` keeps how to run the e2e suites.

This skill is only about new tests. Take no name and no grouping from the existing ones: they get a
refactor pass of their own now and then.

## Steps

1. **List the flows** the change touches, for UX and for DX/AX (see Categories).
2. **Pick each test's level** (see Levels).
3. **Group the tests, then write their titles** (see Grouping and Titles), before any test body.
4. **Make a small fixture for each top GIVEN,** with only what its tests need. A fixture is made for
   its tests, never the tests for a fixture.
5. **Write each body to do what its title says,** and see it fail before the fix.

## Titles

Every `describe` and test title starts with GIVEN, WHEN or THEN, in that order along the path. A top
`describe` may instead name a kind (`SPA`, `MPA`, `SPA + MPA`) or the function under test. Each title
names what it talks about: "it" and "its" only stand for something earlier in the same title.

- **GIVEN** names what is already there: the routes, the user, the data, the server. It mentions
  everything the tests below it use, in concrete words, and a nested GIVEN adds what only some of
  them use: ``GIVEN two routes: `/A/`, with a counter; `/B/`, with a `<Form>` ``, then
  ``GIVEN a third route, `/C/` ``. Say how many there are, and separate several items with
  semicolons.
- **WHEN** says who does what, or the state a user's action leads to:
  ``WHEN the user navigates from `/A/` to `/B/` ``, then
  ``WHEN the `q-route.json` request for `/B/` is in-flight``.
- **THEN** says what the reader sees or gets, in the present tense. A flow goes on with another WHEN
  and THEN: ``THEN `/B/` renders; WHEN the user presses the browser's Back button THEN `/A/` renders``.
- **Names** are capital letters, in the order they come up: `/A/`, then `/B/`. Use a concrete name
  only when it explains itself (`/login/`), and a number when a real app would number the thing
  (`/order/7/`). A route goes by its path, never "route A".
- **Words** are the reader's, as `.agents/glossary/` picks them: what the user sees and the public
  API in e2e tests, the code's own names in unit tests. Code names go in backticks, and on-screen
  labels in single quotes.
- **Details**: give those that change the outcome or that the reader can check, such as a status
  code. Leave out the rest, such as which `<Link>` the user clicks.

## Grouping

The tree must show, on its own, what the feature does, which cases are covered and which are missing.

- **Group by behavior,** never by fixture, helper or the order the tests were written in.
- **One axis per level:** the children of a `describe` differ by one thing, such as when the user
  acts, or how a request answers.
- **Say shared context once,** as high as it holds. The file name says the subject
  (`navigation.e2e.ts`), its top `describe` the kind (`SPA`), and nothing below repeats them.
- **Critical path first,** then its variants, then failures, then edge cases.
- **Draw the grid:** one row per action, one column per moment, one test per cell. An empty cell is a
  gap: add the test, or say why it can't happen or can't differ. Two tests in one cell are
  duplicates: keep one.

The grid of a navigation to `/B/`, and the tree it gives:

|                                            | the `q-loader` request for `/B/` is in-flight | the component's bundle for `/B/` is in-flight |
| ------------------------------------------ | --------------------------------------------- | --------------------------------------------- |
| the user presses the browser's Back button | `/A/` stays                                   | `/A/` renders                                 |
| the user navigates to `/C/`                | only `/C/` renders                            | only `/C/` renders                            |

```
describe("GIVEN two routes: `/A/`; `/B/`, with a component that reads a blocking `routeLoader$`")
  describe("WHEN the user navigates from `/A/` to `/B/`")
    + THEN `/B/` renders
    + WHEN the `q-loader` request for `/B/` is in-flight, and the user presses the browser's Back button THEN `/A/` stays
    + WHEN the component's bundle for `/B/` is in-flight, and the user presses the browser's Back button THEN `/A/` renders
  describe("GIVEN a third route, `/C/`")
    describe("WHEN the user navigates from `/A/` to `/B/`")
      + WHEN the `q-loader` request for `/B/` is in-flight, and the user navigates to `/C/` THEN only `/C/` renders
      + WHEN the component's bundle for `/B/` is in-flight, and the user navigates to `/C/` THEN only `/C/` renders
```

## Levels

Test at the lowest level that can see the behavior, and put unit and spec tests next to the code
they test.

| Level                                                  | Use for                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Unit (`*.unit.ts`)                                     | pure logic, parsers, request handlers, router state                              |
| Spec (`*.spec.tsx` with `ssrRenderToDom`, `domRender`) | rendering, signals, tasks, resume, serialization                                 |
| Vitest over HTTP or build output                       | SSR output, headers, SSG files, bundle contents                                  |
| E2E (`*.e2e.ts`)                                       | real-browser behavior: navigation, history, network timing, chunk loading, focus |

E2E tests cost the most: CI runs each `e2e/qwik-e2e` test in 6 setups. Keep them for the critical
path of a flow, with one flow per test and its stages in `test.step`. Run a variant (SPA and MPA,
JavaScript on and off) only where its outcome can differ.

Whatever the level:

- Serialization, resume, streaming or a loader protocol: test both the writer and the reader.
- Compatibility behavior: test both the current API and the deprecated one it still accepts.
- Rust optimizer transforms: use the optimizer's fixtures and snapshots.

## Categories

Walk this list for every feature, and mark each one N/A or list its tests.

- UX: navigation, history (Back, Forward), forms and actions, loading states, errors, slow or no
  network, accessibility, keyboard.
- DX: types, error and warning messages, dev server, build output and size, SSR and streaming,
  serialization.

Tag an e2e test `@cross-browser` when its result can differ by browser or OS, such as focus,
scrolling or the back/forward cache: `test('WHEN … THEN …', { tag: '@cross-browser' }, …)`.

## Checks

- Read the tree again: each path reads as one sentence, and the `describe` lines alone read as an
  outline of the feature.
- Print its grids, and give each empty cell a test or a reason:

  ```bash
  node .agents/skills/qwik-test-coverage/scripts/test-grid.mjs trees.md
  ```

- Once the bodies exist, run `pnpm lint.eslint`, which checks every title that starts with GIVEN,
  WHEN or THEN. Then print the tree the runner sees and read it again:
  `pnpm vitest list --no-static-parse <file>`, or
  `pnpm playwright test --list --config <config> <file>`. `test-grid.mjs` reads both.

## Example

```ts
test.describe('SPA', () => {
  test.describe('GIVEN two routes: `/A/`; `/B/`, with a blocking `routeLoader$`', () => {
    test.describe('WHEN the user navigates from `/A/` to `/B/`', () => {
      test('THEN `/B/` renders in 1 round trip', async ({ page }) => {});
      test.describe('WHEN the `q-loader` request for `/B/` is in-flight', () => {
        test('THEN the URL is `/B/`, and `/A/` stays on screen', async ({ page }) => {});
        test("WHEN the user presses the browser's Back button THEN `/A/` stays", async ({
          page,
        }) => {});
      });
    });
    test('GIVEN a third route, `/C/` WHEN the user navigates from `/A/` to `/B/`, then to `/C/` before `/B/` renders THEN only `/C/` renders', async ({
      page,
    }) => {});
  });
});
```
