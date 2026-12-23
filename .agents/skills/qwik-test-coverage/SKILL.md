---
name: qwik-test-coverage
description:
  Use when planning, writing, naming, grouping or reviewing tests in the Qwik repo, including
  picking a test's level, covering a feature's UX, DX and AX, and writing describe and test titles.
---

# Qwik Test Coverage

Use this skill to decide which tests a change needs, at which level, and how to name and group them.

The result is a tree of titles. Someone who doesn't know the code should read it once and know who
acts, what they do and when, and what they get.

Think about coverage from scratch, but reuse the structure of the tests that exist. Restructure them
only when the user asks for it, or when your change makes that structure wrong, such as a `describe`
that names a function you split or a behavior you remove.

## Steps

Each step has its section below. Finish steps 1 to 7 before you write any test body.

1. **Coverage:** think about what the end-user or the developer would do, and anything else related
   that they could do.
2. **Levels:** pick the level of each case.
3. **Grouping:** find the situations the cases share, such as a slow network or unsaved changes, and
   what differs between them.
4. **Grid:** cross what the end-user or the developer does with when they do it, to find the missing
   cases.
5. **Tree:** turn the grid into `describe` blocks and test titles.
6. **Existing tests:** compare the tree with the related tests that exist, and fit it into their
   structure.
7. **Read back:** read the whole tree as someone who doesn't know the code.
8. **Test bodies:** write the fixtures, then the bodies.

## Example

The grid, for a user who navigates from `/A/` to `/B/` in an SPA:

|                                            | the `q-loader` request for `/B/` is in-flight | the component's bundle for `/B/` is in-flight |
| ------------------------------------------ | --------------------------------------------- | --------------------------------------------- |
| nothing else                               | `/A/` stays on screen                         | `/A/` stays on screen                         |
| the user clicks the counter                | it goes up                                    | it goes up (today, it does not)               |
| the user presses the browser's Back button | `/A/` stays                                   | `/A/` renders                                 |
| the user navigates to `/C/`                | only `/C/` renders                            | `/C/` renders, and Back returns to `/B/`      |

The tree it gives, with the `for` and `describe` lines the test file will have, `+` for a new test
and `+❌` for one that fails on today's code (the `qwik-plan` skill lists every mark):

```
navigation.e2e.ts
describe("GIVEN a user navigating in an SPA, on a network so slow that they can do something else before the route renders")
  describe("GIVEN three routes: `/A/`; `/B/`, with a blocking `routeLoader$`; `/C/`")
    describe("WHEN the user navigates from `/A/` to `/B/`")
      + THEN `/B/` renders in 1 round trip
      describe("WHEN the `q-loader` request for `/B/` is in-flight")
        + THEN the URL is `/B/`, and `/A/` stays on screen
        + GIVEN a counter on `/A/` WHEN the user clicks the counter THEN it goes up
        + WHEN the user presses the browser's Back button THEN `/A/` stays
        + WHEN the user navigates to `/C/` THEN only `/C/` renders
      describe("WHEN the component's bundle for `/B/` is in-flight")
        + THEN the URL is `/B/`, and `/A/` stays on screen
        +❌ GIVEN a counter on `/A/` WHEN the user clicks the counter THEN it goes up (today, it does not)
        + WHEN the user presses the browser's Back button THEN `/A/` renders
        + WHEN the user navigates to `/C/` THEN `/C/` renders; WHEN the user presses the browser's Back button THEN `/B/` renders
    for (const api of ['`<Link>`', '`nav()`'])
      + WHEN the user opens `/A/`, then navigates to `/B/` at once, by ${api} THEN `/B/` renders after one `q-loader` request
  + GIVEN one route, `/A/`, with a `#section` WHEN the user navigates from `/A/` to `/A/#section` THEN the URL is `/A/#section`, and no request goes out
describe("GIVEN a user navigating in an MPA, on a network so slow that they can do something else before the route renders")
  describe("GIVEN two routes: `/A/`; `/B/` WHEN the user navigates from `/A/` to `/B/`, and the HTML document request for `/B/` is in-flight")
    + GIVEN a counter on `/A/` WHEN the user clicks the counter THEN it goes up
    + GIVEN a third route, `/C/` WHEN the user navigates to `/C/` THEN only `/C/` renders
  + GIVEN one route, `/A/`, with a `#section` WHEN the user navigates from `/A/` to `/A/#section` THEN the URL is `/A/#section`, and no request goes out
```

In a unit test, the top `describe` names the function, and GIVEN holds its input. Leave WHEN out
when the call itself is all that happens:

```
prefetch-route.unit.ts
describe("fetchRouteData")
  describe("WHEN a hover's `q-route.json` request for `/A/` is in-flight")
    + WHEN a click follows THEN one request answers both
    + WHEN two clicks follow THEN the second click sends its own request
  + GIVEN the path `//evil.test/` on `https://site.test` THEN the request goes to `https://site.test//evil.test/q-route.json`
```

## 1. Coverage

Think about what the end-user or the developer would do, and anything else related that they could
do. Start from scratch: leave the existing tests closed until step 6.

For a click on a `<Link>`, they could also press the browser's Back button, click another `<Link>`,
type in a form or go offline before the route renders.

- The UX, DX and AX areas in `.agents/glossary/general.md` are typical cases to think about.
- For serialization, resume, streaming or a loader protocol, cover both the writer and the reader.
- When Qwik still accepts a deprecated API, cover both that API and the one that replaces it.

Write one line per case: what is there, what they do and when, what they get.

## 2. Levels

Test at the lowest level that can see the behavior, and put unit and spec tests next to the code
they test.

| Level                                                  | Use for                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Unit (`*.unit.ts`)                                     | pure logic, parsers, request handlers, router state                              |
| Spec (`*.spec.tsx` with `ssrRenderToDom`, `domRender`) | rendering, signals, tasks, resume, serialization                                 |
| Vitest over HTTP or build output                       | SSR output, headers, SSG files, bundle contents                                  |
| E2E (`*.e2e.ts`)                                       | real-browser behavior: navigation, history, network timing, chunk loading, focus |

- E2E tests cost the most: CI runs each `e2e/qwik-e2e` test in 6 setups. Run a variant (SPA and MPA,
  JavaScript on and off) only where its result can differ. The `qwik-e2e` skill says how to run
  them.
- Rust optimizer transforms: use the optimizer's fixtures and snapshots.

## 3. Grouping

- **Start with the situations.** A top GIVEN says what the world of the end-user or the developer is
  like, so the reader knows why the tests below matter. It states a fact; the results stay in the
  THENs. A file can have several, such as one for SPA and one for MPA. A file with no such situation
  starts with the routes.
  - Do:
    `GIVEN a user navigating in an SPA, on a network so slow that they can do something else before the route renders`,
    then `GIVEN a user navigating in an MPA, on a network so slow …`
  - Don't: `SPA`, which doesn't say why the tests matter
  - Don't: `The user can keep using the current route until the next one renders`, which is a result
- **Below them, extract what repeats.** A GIVEN or WHEN that one test needs goes in its title. One
  that two tests or more need goes in the lowest `describe` that holds them all. A GIVEN can go at
  any depth, even under a WHEN, as long as it comes before the WHEN that uses it. Leave a repeat
  only where moving it up would change another test's result, or the order things happen in.
  - Do: ``GIVEN three routes: `/A/`; `/B/`; `/C/` `` above the tests, when several of them visit
    `/C/`
  - Do: ``GIVEN a counter on `/A/` WHEN …`` in the title of the one test that clicks the counter
  - Don't: ``GIVEN a third route, `/C/` `` in the title of each test that visits `/C/`
- **One difference per level:** the children of a `describe` differ by the situation, by who acts,
  by what they do, by when they do it, or by how a request answers. Pick one.
- **Loop over cases that have the same results,** in the tree as in the test file, so each case is a
  test of its own whose title names it.
  - Do: ``for (const api of ['`<Link>`', '`nav()`'])`` above
    ``WHEN the user navigates to `/B/` by ${api} THEN `/B/` renders``
  - Don't: ``WHEN the user navigates to `/B/` by `<Link>` or `nav()` THEN `/B/` renders``
- **Open each `describe` once,** so one block holds everything that happens there. A case with a
  result of its own leaves the loop and gets its own block, even if a few titles are then written
  twice.
  - Do: a loop over the two requests with all their tests, then a block with all the tests for
    ``WHEN the component's bundle for `/B/` is in-flight``
  - Don't: a loop over the requests and the bundle for the tests that end the same way, then a
    second loop over the requests for the others
- **A `describe` holds two titles or more.** Join a lone one with its block's title.

## 4. Grid

Draw one row per thing the end-user or the developer does and one column per moment they do it, with
the result in each cell. For an empty cell, add the case, say why it can't happen, or ask what
should happen.

For a dev server feature, a row could be "the developer renames a route file", and the columns
"before the dev server starts" and "while it runs".

## 5. Tree

Turn the grid's columns into `describe` blocks and its cells into tests. Put the critical path
first, then its variants, failures and edge cases.

Every title starts with GIVEN, WHEN or THEN, and every test ends with a THEN. Only the top
`describe` of a unit test may differ: it names the function.

- **GIVEN: what is there before the end-user or the developer acts.** Someone could build the page
  from the GIVENs above a test. Say how many routes there are, and separate them with semicolons.
  - Do: ``GIVEN two routes: `/A/`; `/B/`, with a blocking `routeLoader$` ``
  - Don't: ``GIVEN `/B/`, with one component``: the user starts on `/A/`, and what is the component
    for?
- **WHEN: what the end-user or the developer does, or a state it leads to.**
  - Do: ``WHEN the user navigates from `/A/` to `/B/` ``, then
    ``WHEN the `q-loader` request for `/B/` is in-flight``
  - Don't: ``GIVEN `/B/` is loading``: the user's click caused it
- **THEN: what the reader sees or gets,** in the present tense. When there is a result to check
  midway, the flow goes on in the same title:
  ``THEN `/B/` renders; WHEN the user presses the browser's Back button THEN `/A/` renders``.
- **Each title names what it talks about.** "It" and "its" only stand for something earlier in the
  same title, and the same action or moment has the same words everywhere.
  - Do: ``WHEN the `q-loader` request for `/B/` is in-flight``
  - Don't: ``WHEN its `q-loader` request is in-flight``
- **Names are capital letters,** in the order they come up: `/A/`, then `/B/`. Use a real name only
  when it explains itself.
  - Do: `/A/`, `/login/`, `/order/7/`
  - Don't: `/to-data/`, `route A`
- **Words are the reader's:** what the end-user sees and the public API in e2e tests, the code's own
  names in unit tests. Look each one up in `.agents/glossary/`. Code goes in backticks, on-screen
  labels in single quotes.
- **Keep every detail that changes the result, and no other.** A title may be long.
  - Do: ``GIVEN two routes: `/A/`; `/B/`, with a blocking `routeLoader$` ``
  - Don't:
    ``GIVEN two routes: `/A/`; `/B/`, with a component that reads a blocking `routeLoader$` ``: a
    `routeLoader$` is there to be read

## 6. Existing Tests

Now open the related tests that exist, and look at their coverage and their structure.

- **They already cover a case:** leave it out of your tree.
- **A case fits in one of their `describe` blocks:** add it there.
- **A case fits in none:** add a block next to the closest one, and tell the user if a refactor
  would make the file clearer.
- **You restructure,** for one of the two reasons at the top of this skill: do it in a commit of its
  own, apart from the new tests.

## 7. Read Back

Read old and new tests together, and fix what fails in yours:

- Read the `describe` lines alone: do they tell the situation, who does what, and when?
- Read each test with the lines above it: is it one clear sentence? Does it use what its GIVENs
  mention, and nothing they leave out?
- Is a GIVEN or WHEN written twice where one `describe` could hold both tests?
- Does each cell of the grid have a test, a reason or a question? This prints the grids of a tree:
  `node .agents/skills/qwik-test-coverage/scripts/test-grid.mjs trees.md`. It draws one only where
  two moments share an action, and leaves nested GIVENs out: check the other cases by hand.

## 8. Test Bodies

- Write the fixtures from the GIVENs, small, with only what the titles mention.
- Write each body to do what its title says, and see it fail before the fix.
- Tag an e2e test `@cross-browser` when its result can differ by browser or OS, such as focus,
  scrolling or the back/forward cache: `test('WHEN … THEN …', { tag: '@cross-browser' }, …)`.
- Run `pnpm lint.eslint`, then list the titles the runner sees and read them back again.
  `test-grid.mjs` reads both lists too:

```bash
pnpm vitest list --no-static-parse <file>
pnpm playwright test --list --config <config> <file>
```
