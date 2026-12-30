---
name: qwik-test-coverage
description:
  Use when planning, writing, naming, grouping or reviewing tests in the Qwik repo, including
  picking a test's level, covering a feature's UX, DX, AX and performance, and writing describe and
  test titles, or when measuring whether a change makes Qwik slower or bigger.
---

# Qwik Test Coverage

Load the `qwik-prose` skill now.

- **The result is a tree of titles.** Someone who doesn't know the code should read it once and know who
  acts, what they do and when, and what they get.
- **Follow the sections below in order,** and finish 1 to 4 before you write any test body.
- **Restructure existing tests** only when the user asks for it, or when your change makes their structure
  wrong, such as a `describe` that names a function you split. Do it in a commit of its own, before the
  change, without touching the test bodies.

## 1. Coverage

The flow the feature was built for is only one of many. To find the others:

1. Write the lists and the grid from scratch, without opening the existing tests.
2. Read the existing tests.
3. Redo the lists and the grid with what you missed: the cases these tests cover, and the new ideas they give
   you.

### Lists

```md
- **What reaches the change:** `API` X; `API` Y; logic Z
- **Starting states:** X is closed; X is open on page load
- **Actions:** the user does X; does X again; does Y elsewhere; does X by keyboard; leaves
- **Outside changes:** the network goes offline; the session expires; another tab changes the same data; a new version is deployed
- **Moments:** the bundle for X is in-flight; the request for Y is in-flight; X renders; X is done // each wait that an action starts, then once it's over
```

- **What reaches the change** is each API and code path that runs the code to change, even those that the issue
  doesn't name. In the grid, each one is a starting state.
- **Keep** only the actions and outside changes that can affect this feature. When unsure, keep them.
- **Think again about what they expect at each moment.** A user who clicks the trigger of an open popover
  wants to close it. One who clicks it again while its bundle is in-flight saw nothing happen, and still
  wants it to open.
- **Typical cases:** read the UX, DX, AX and Performance areas in `.agents/glossary/general.md`.
- **Serialization, resume, streaming or a loader protocol:** cover both the writer and the reader.
- **A deprecated API that Qwik still accepts:** cover both that API and the one that replaces it.

### Grid

Cross the lists: one grid per starting state, one row per action or outside change, one column per moment.
After each result, ask what they do next, and stop when they are back in a state you covered.

```md
|                          | the request for X is in-flight | the bundle for X is in-flight |
| ------------------------ | ------------------------------ | ----------------------------- |
| nothing else             | Y                              | Y                             |
| the user does X again    | Y                              | Y'                            |
| the network goes offline | Z                              | Z (today, Z')                 |
```

### Existing Tests

Read the tests of this feature, and of the ones closest to it. When their titles use GIVEN, WHEN and THEN,
`test-grid.mjs` prints their grids. Then, in the grid you redo, mark each cell:

```md
// ✓ an existing test covers it, + a new test does, (1) no test does

|                          | the request for X is in-flight | the bundle for X is in-flight |
| ------------------------ | ------------------------------ | ----------------------------- |
| nothing else             | Y ✓                            | Y ✓                           |
| the user does X again    | Y +                            | (1)                           |
| the network goes offline | Z +                            | Z (today, Z') +               |

1. X does Y because of Z. // it can't happen, it can't differ from another cell, or what you need to know
```

## 2. Levels

Test at the lowest level that can see the behavior.

| Level                                                    | Use for                                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Unit (`*.unit.ts(x)`)                                    | pure logic, parsers, request handlers, router state                              |
| Spec (`*.spec.ts(x)` with `ssrRenderToDom`, `domRender`) | rendering, signals, tasks, resume, serialization                                 |
| Vitest over HTTP or build output                         | SSR output, headers, SSG files, bundle contents                                  |
| E2E (`*.e2e.ts`)                                         | real-browser behavior: navigation, history, network timing, chunk loading, focus |

- **E2E tests cost the most:** CI runs each `e2e/qwik-e2e` test in 6 setups. Run a variant, such as SPA and
  MPA, only where its result can differ. To run them, load the `qwik-e2e` skill.
- **Rust optimizer transforms:** use the optimizer's fixtures and snapshots.
- **Performance:** check what a test can count, such as round trips, requests or bytes, since a duration
  depends on the machine.
  - **Round trips and long tasks:** `e2e/preloader-e2e`.
  - **Core, preloader and qwikloader sizes:** `ssg-snapshot.e2e.ts`.
  - **Core's speed and memory:** `pnpm test.bench`.

### Measuring Performance

- **Compare `main` and your branch on the same machine,** by turns, several times each. A difference smaller
  than the one between two runs of `main` is noise.
- **`pnpm test.bench` can pass on a slowdown:** it lets a scenario take 1.5 to 3 times as long as the stored
  result. Compare the `factor` that it prints for each scenario on both branches.
- **Count bytes** on the first load, on an SPA navigation, and on a second visit.
- **Grow the input,** such as rows, listeners, or routes for a build. Its time may not grow faster than the
  input.
- **Look for what it costs elsewhere.** Fewer round trips can mean over-preloading, and a faster first click a
  slower FCP. Put every number that moves in one table. When some get worse, the user decides.
- **Find the cause before you fix a slowdown.** Profile it, such as with `node --cpu-prof`, then measure the
  fix too.

## 3. Grouping

- **One e2e file per problem,** named after what the end-user or the developer is trying to do:
  `navigation.e2e.ts`, not `loader-redirect.e2e.ts`. A test goes with the problem they would report if it
  failed. When two fit, it goes beside the tests that share its setup.
- **Extract what repeats** to the lowest `describe` that holds every test that needs it. What one test
  needs stays in its title. Leave a repeat only where moving it up would change another test's result, or
  the order things happen in.
- **One difference per level:** the children of a `describe` differ by the situation, by who acts, by what
  they do, by when they do it, or by how a request answers. Pick one.
- **Loop over cases that take the same steps.** When they end differently, put each result in the loop,
  beside its case.
- **A `describe` holds two titles or more.** Join a lone one with its block's title.

## 4. Tree

Turn the grid's columns into `describe` blocks and its cells into tests. In an e2e test:

```
navigation.e2e.ts
describe("GIVEN an SPA") // a fact that no line below says; `GIVEN an MPA` would be a second block
  describe("GIVEN three routes: `/A/`; `/B/`, with a blocking `routeLoader$`; `/C/`") // enough to build the page
    describe("WHEN the user navigates from `/A/` to `/B/`") // what they do
      + THEN `/B/` renders in 1 round trip // the critical path first, then variants, failures and edge cases
      for (const [requestOrBundle, currentRoute] of [['`q-loader` request', '`/A/`'], ["component's bundle", '`/B/`']]) // each case beside its result
        describe("WHEN the ${requestOrBundle} for `/B/` is in-flight") // a state that their action leads to
          + 🤔1 THEN the URL is `/B/`, and `/A/` stays on screen // misleading, and the URL could also change only once `/B/` renders
          + GIVEN a counter on `/A/` WHEN the user clicks the counter THEN it goes up (today, it does not while the component's bundle for `/B/` is in-flight) // a GIVEN that only this test needs
          + WHEN the user navigates to `/C/` THEN only `/C/` renders; WHEN the user presses the browser's Back button THEN ${currentRoute} renders // a result to check midway
```

In a unit or spec test:

```
file.unit.ts // named after the file it tests, and next to it
describe("functionX")
  + GIVEN X THEN it returns Y // no WHEN: the call is all that happens
```

The marks, in this order, with no space between emojis:

```
✓ title // exists, under its real name unless a rename reads clearer
+ title // new
~ title -> new title // renamed
~ title // only its body changes
~ title (moved from X)
- title // removed
+ title (today, X) // fails on code that already exists
+ ❌ title (today, X) // still fails with the PR's code, on purpose
+ 🤔1,3 title // another result is viable: 1 and 3 in Behavior to confirm
```

- **A state that the user's action caused** is a WHEN, never a GIVEN.
- **A title names what it talks about:** "the `q-loader` request for `/B/`", not "its request". The same
  action or moment has the same words everywhere.
- **Names are capital letters,** in the order they come up: `/A/`, then `/B/`. Use a real one only when it
  explains itself, such as `/login/`.
- **Words are the reader's:** what the end-user sees and the public API in e2e tests, the code's own names
  in unit tests. Code goes in backticks, on-screen labels in single quotes.
- **Keep every detail that changes the result, and no other.** A title may be long.
- **"(today, X)"** only says what its own test shows. When several tests fail in the same cases of a loop
  only, say which cases once, at the end of the `describe` line.

When the file already has tests, put each case in the `describe` it fits. When it fits in none, add a block
next to the closest one, and tell the user if a refactor would make the file clearer.

Before you write any test body, check the tree:

- **Missing cases:** `node .agents/skills/qwik-test-coverage/scripts/test-grid.mjs trees.md` prints its grids,
  with `no test` where a case may be missing, then the actions that no test acts after. It only knows what the
  tree names, and leaves nested GIVENs out: compare them with yours. A `(+3)` counts the tests nested under a
  cell: a lower count than in the next column is a gap too.
- **Each THEN, as the end-user or the developer,** with what is on screen in front of you: do its parts agree,
  and is it what they expect? Doubt a result even when the code gives it on purpose, and when the code or its
  tests are your only source. When another result is clearly better, write that one instead. Otherwise, when it
  fits [Behavior to confirm](../qwik-prose/references/points-to-review.md#behavior-to-confirm), mark it `🤔1`
  and list it there.
- **Each new title about code that already exists:** run its steps in a throwaway test that you never commit,
  and add "(today, X)" when it fails. Reading the code is not enough. Tell the user which ones you couldn't
  run.
- **Repeats:** `node .agents/skills/qwik-test-coverage/scripts/test-repeats.mjs trees.md` lists what to move up
  to a `describe` or put in a loop.

When the user only asks for the tests, give them these, in this order:

```md
## 🤔 Behavior to confirm

## Tests

[test trees]

## Grids

[grids]
```

## 5. Test Bodies

- **Fixtures** come from the GIVENs, small, with only what the titles mention. Files share their setup in
  fixtures and helpers, never in `describe` blocks: each file must read on its own.
- **A body** does what its title says.
- **To act during a wait,** hold the request, the bundle or the render until the action is done. Slowing the
  network or the CPU makes the test depend on the speed of the machine.
- **`{ tag: '@cross-browser' }`** goes on an e2e test whose result can differ by browser or OS, such as
  focus, scrolling or the back/forward cache.

In a unit test:

```ts
import { describe, expect, it } from 'vitest';

describe('functionX', () => {
  it.each([
    { input: 'X', result: 'Y' }, // each case beside its result
    { input: "X'", result: "Y'" },
  ])('GIVEN $input THEN it returns $result', ({ input, result }) => {
    expect(functionX(input)).toBe(result);
  });

  it('GIVEN Z THEN it throws', () => {
    expect(() => functionX('Z')).toThrow('message Z');
  });
});
```

In a spec test:

```tsx
import { Fragment as Component, Fragment as Signal, component$, useSignal } from '@qwik.dev/core';
import { domRender, ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { describe, expect, it } from 'vitest';

// Both renders: SSR then resume, and a client render
describe.each([{ render: ssrRenderToDom }, { render: domRender }])(
  '$render.name: useX()',
  ({ render }) => {
    it('GIVEN X WHEN the user clicks the button THEN it shows Y', async () => {
      const Cmp = component$(() => {
        const signalX = useSignal('X');
        return <button onClick$={() => (signalX.value = 'Y')}>{signalX.value}</button>;
      });

      const { vNode, container } = await render(<Cmp />);
      await trigger(container.element, 'button', 'click');

      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <button>
            <Signal ssr-required>Y</Signal>
          </button>
        </Component>
      );
    });
  }
);
```

In an e2e test:

```ts
import { expect, test } from '@playwright/test';
import { holdRequest, waitForQwikloader } from './e2e-helpers';

test.describe('GIVEN `/B/` renders the value of its `routeLoader$` WHEN the user navigates from `/A/` to `/B/`', () => {
  test('WHEN the `q-loader` request for `/B/` is in-flight THEN `/A/` stays on screen until it answers', async ({
    page,
  }) => {
    await page.goto('/A/');
    await waitForQwikloader(page); // a click before that does nothing
    const { requested, release } = await holdRequest(page, '**/B/q-loader-*.json');

    await page.getByRole('link', { name: 'B' }).click();
    await requested;
    await expect(page.getByRole('heading', { name: 'A' })).toBeVisible();

    release();
    await expect(page.getByRole('heading', { name: 'B' })).toBeVisible();
  });
});
```

Before you write the code, run each new test that expects something new, and check that it fails for the
expected reason. When a missing build or your environment blocks the run, say so, and run it as soon as you
can. Then make the smallest change that passes.

## 6. Review

With the code and the tests written, look for what they miss. Add each missing test, or tell the user why it
needs none:

- **Each cell of the grid:** which test covers it?
- **Each part of the change:** which test fails if you remove it?
- **Each test:** does its body check what its title says?
- **What you learned while coding:** does it add a state, an action or a moment to the grid?

Then run `pnpm lint.eslint`, and list the titles the runner sees. `test-grid.mjs` reads both lists too:

```bash
pnpm vitest list --no-static-parse <file>
pnpm playwright test --list --config <config> <file>
```
