---
name: qwik-test-coverage
description:
  Use when planning, writing, naming, grouping or reviewing tests in the Qwik repo, including
  picking a test's level, covering a feature's UX, DX, AX and performance, and writing describe and
  test titles.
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

1. **Coverage:** list the states the feature can start in, what the end-user or the developer can
   do, what can change around them, and when.
2. **Levels:** pick the level of each case.
3. **Grouping:** pick the file of each e2e case, then find the situations the cases share, such as a
   slow network or unsaved changes, and what differs between them.
4. **Grid:** cross these lists, to find the missing cases.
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
| the user navigates to `/B/` again          | `/B/` renders after one `q-loader` request    | `/B/` renders after one `q-loader` request    |
| the user presses the browser's Back button | `/A/` stays on screen                         | `/A/` stays on screen                         |
| the user navigates to `/C/`                | only `/C/` renders, and Back returns to `/A/` | only `/C/` renders, and Back returns to `/B/` |

The tree it gives, with the `for` and `describe` lines the test file will have, `+` for a new test
and `+ ❌` for one that fails on today's code (Marks, under step 5, lists them all):

```
navigation.e2e.ts
describe("GIVEN a user navigating in an SPA, on a network so slow that they can do something else before the route renders")
  describe("GIVEN three routes: `/A/`; `/B/`, with a blocking `routeLoader$`; `/C/`")
    describe("WHEN the user navigates from `/A/` to `/B/`")
      + THEN `/B/` renders in 1 round trip
      for (const [requestOrBundle, currentRoute] of [['`q-loader` request', '`/A/`'], ["component's bundle", '`/B/`']])
        describe("WHEN the ${requestOrBundle} for `/B/` is in-flight")
          + THEN the URL is `/B/`, and `/A/` stays on screen
          + ❌ GIVEN a counter on `/A/` WHEN the user clicks the counter THEN it goes up (today, it does not while the component's bundle for `/B/` is in-flight)
          + WHEN the user navigates to `/B/` again THEN `/B/` renders after one `q-loader` request
          + WHEN the user presses the browser's Back button THEN `/A/` stays on screen
          + WHEN the user navigates to `/C/` THEN only `/C/` renders; WHEN the user presses the browser's Back button THEN ${currentRoute} renders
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

Leave the existing tests closed until step 6.

The flow the feature was built for is only one of many. Write four lists to find the others:

- **Starting states:** each state the feature can be in before anyone acts. A popover can be closed,
  or open on page load.
- **Actions:** what the end-user or the developer can do in each state: the same action again,
  another one elsewhere, the same one by keyboard, or leaving.
- **Outside changes:** what can change around them, without them: the network goes offline, their
  session expires, a second tab or another user changes the same data, a new version is deployed.
- **Moments:** during each wait that an action starts, then once it's over. A bundle or a request is
  in-flight, a render or an animation runs: on a slow network or a low-end device, each one lasts
  long enough to act in.

Keep only the actions and outside changes that can affect this feature. Switching tabs matters for a
route that refetches when the user comes back, not for a popover. When unsure, keep it.

Cross what is left. After each result, ask what they do next, and stop when they are back in a state
you covered.

The same action can mean something else at another moment, so think again about what they expect. A
user who clicks the trigger of an open popover wants to close it. One who clicks it again while its
bundle is in-flight saw nothing happen, and still wants it to open.

- The UX, DX, AX and Performance areas in `.agents/glossary/general.md`, with the user actions and
  the outside changes under UX, are typical cases to think about.
- For serialization, resume, streaming or a loader protocol, cover both the writer and the reader.
- When Qwik still accepts a deprecated API, cover both that API and the one that replaces it.

Write one line per case: what is there, what they do and when, what they get.

## 2. Levels

Test at the lowest level that can see the behavior. Put unit and spec tests next to the code they
test, in a file named after it: `route-loaders.unit.ts` for `route-loaders.ts`.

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
- Performance: check what a test can count, such as round trips, requests or bytes, since a duration
  depends on the machine. `e2e/preloader-e2e` counts round trips and finds long tasks,
  `ssg-snapshot.e2e.ts` caps the size of the core, preloader and qwikloader bundles, and
  `pnpm test.bench` compares core's speed and memory with the saved results.

## 3. Grouping

- **One e2e file per problem,** named after what the end-user or the developer is trying to do, not
  after an API, a fix or a PR. A test goes with the problem they would report if it failed. When two
  fit, it goes beside the tests that share its setup.
  - Do: `navigation.e2e.ts`, for a `routeLoader$` that redirects: if it fails, the user sees the
    wrong page
  - Don't: `loader-redirect.e2e.ts`, which is named after the API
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
- **Loop over cases that take the same steps,** in the tree as in the test file, so each case is a
  test of its own whose title names it, and you write each `describe` and title once. When the cases
  end differently, put each result in the loop, beside its case.
  - Do:
    ``for (const [requestOrBundle, currentRoute] of [['`q-loader` request', '`/A/`'], ["component's bundle", '`/B/`']])``
    above one block, with
    ``WHEN the user navigates to `/C/`, then presses the browser's Back button THEN ${currentRoute} renders``
  - Don't: a block for each case, which repeats the titles of the other
  - Don't: ``WHEN the user navigates to `/B/` by `<Link>` or `nav()` THEN `/B/` renders``
- **A `describe` holds two titles or more.** Join a lone one with its block's title.

## 4. Grid

For each starting state, draw one row per action or outside change and one column per moment it
happens, with the result in each cell. For an empty cell, add the case, or tell the user why it
can't happen, why it can't differ from another cell, or what you need to know.

For a dev server feature, a row could be "the developer renames a route file", and the columns
"before the dev server starts" and "while it runs".

## 5. Tree

Turn the grid's columns into `describe` blocks and its cells into tests. Columns with the same rows
share one block, in a loop. Put the critical path first, then its variants, failures and edge cases.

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

### Marks

Write one tree per test file, in a code block, and start each test with its mark:

- `✓` for a test that exists, `+` for a new one, `~` for a changed one, `-` for a removed one.
- Existing tests keep their real names unless a rename reads clearer. Write a changed test as
  `~ previous name -> new name`, `~ name` when only its body changes, or
  `~ name (moved from <where it was>)` when it only moves.
- `❌` comes next, when the code already exists and the test fails on it. End the title with what
  happens today: `+ ❌ WHEN the user clicks the counter THEN it goes up (today, it does not)`.
  - That note only says what its own test shows: a failure that no test checks needs a test.
  - When several tests fail in the same cases of a loop only, say which cases once, at the end of
    the `describe` line.
  - Run a case to know that it fails, or tell the user that you only read the code.
- `🤔1` comes after it, on a test that may expect the wrong behavior: `+ 🤔1 WHEN …`. The number
  points to Behavior to confirm, below, and the test gives no reason of its own.
- `⚠️B1` comes last, on a test that covers a risk: `+ ⚠️B1 WHEN …`. The ID points to the plan's
  Solutions and risks. A PR description uses the number from its own Risks section instead:
  `+ ⚠️2 WHEN …`.
- Write each emoji once, with no spaces: commas between its numbers, and a dash for a range, as in
  `+ ❌🤔2⚠️1,4 WHEN …` or `+ ⚠️1-4 WHEN …`.

On GitHub, fold the trees as the Test Trees section of the `qwik-pull-request` skill says.

### Behavior to confirm

A test can pass and still expect the wrong behavior. List each result you're unsure is right for the
end-user or the developer in a `## 🤔 Behavior to confirm` section, above the test trees. The user
settles each one, and reviewers weigh them too, so the section says which results are deliberate.

- Number them, and write each one once, however many tests share it. In five sentences at most: what
  the end-user or the developer gets, why it may be wrong, the other result, and the
  **Agent's pick**.
- When the user chooses that result over the other one, put 👀 before the title, and replace the
  agent's pick with the **Author's choice** and their reason. A point they discussed but didn't
  settle gets no 👀.
- Keep a 👀 point, and the `🤔` on its tests, for as long as the code gives that result. When the
  user asks to remove one, tell them it stays on purpose, so that reviewers can weigh the question
  too. Remove it only if they still want to.
- When the code no longer gives that result, fix the tests, then remove the point and its marks.
- Keep risks out. To tell them apart, suppose the code does exactly what was planned. If the result
  could still be wrong for the end-user or the developer, it's a behavior to confirm. If only a
  mistake in the code could make it wrong, now or in a later change, it's a risk: a test settles it.
  What gets slower or heavier is a risk too, even when it's planned.
- Leave the section out when you have no doubt.

```md
## 🤔 Behavior to confirm

1. 👀 **The URL changes before the screen does.** After the click, the URL is `/B/` while `/A/` is
   still on screen, for as long as the network takes. The other result is that the URL stays `/A/`
   until `/B/` renders. **Author's choice:** keep `/B/`, because WebKit can ignore a history entry
   pushed after the click is over, and Back would then leave `/A/`.
2. **The current route changes before the screen does.** While only the component's bundle for `/B/`
   is in-flight, the current route is already `/B/`, though the user still sees `/A/`. The other
   result is that it stays `/A/` until `/B/` renders. **Agent's pick:** `/A/`, so that the current
   route is always the one on screen.
```

## 6. Existing Tests

Now open the related tests that exist, and look at their coverage and their structure.

- **They already cover a case:** leave it out of your tree, and tell the user which test covers it.
- **A case fits in one of their `describe` blocks:** add it there.
- **A case fits in none:** add a block next to the closest one, and tell the user if a refactor
  would make the file clearer.
- **You restructure,** for one of the two reasons at the top of this skill: do it in a commit of its
  own, before the change and the new tests, without touching the test bodies.

## 7. Read Back

Read old and new tests together, and fix what fails in yours:

- Read the `describe` lines alone: do they tell the situation, who does what, and when?
- Read each test with the lines above it: is it one clear sentence? Does it use what its GIVENs
  mention, and nothing they leave out?
- Read each THEN as the end-user or the developer, with what is on screen in front of you: do its
  parts agree, and is it what they expect? In ``THEN the URL is `/B/`, and `/A/` stays on screen``,
  the two parts don't. Doubt a result even when the code gives it on purpose, and when the code or its
  tests are your only source. Mark each doubt `🤔1` and list it in Behavior to confirm.
- Is anything written twice? This lists each GIVEN, WHEN, THEN and loop that repeats under one top
  `describe`: `node .agents/skills/qwik-test-coverage/scripts/test-repeats.mjs trees.md`. Move it up
  to a `describe`, or loop over the cases, until each repeat left has a reason: another situation,
  or a result that differs in every cell of the grid.
- Does each cell of the grid have a test, or a line for the user about why not? This prints the
  grids of a tree: `node .agents/skills/qwik-test-coverage/scripts/test-grid.mjs trees.md`. It
  writes `no test` where a case may be missing, then lists the actions that no test acts after. It
  only knows the states, actions and moments that the tree names, and leaves nested GIVENs out:
  compare it with your four lists by hand. A `(+3)` counts the tests nested under a cell: a lower
  count than in the next column is a gap too.

## 8. Test Bodies

- Write the fixtures from the GIVENs, small, with only what the titles mention.
- Write each body to do what its title says.
- To act during a wait, hold the request, the bundle or the render until the action is done. A test
  that slows the network or the CPU instead depends on the speed of the machine.
- Tag an e2e test `@cross-browser` when its result can differ by browser or OS, such as focus,
  scrolling or the back/forward cache: `test('WHEN … THEN …', { tag: '@cross-browser' }, …)`.
- Run `pnpm lint.eslint`, then list the titles the runner sees and read them back again.
  `test-grid.mjs` reads both lists too:

```bash
pnpm vitest list --no-static-parse <file>
pnpm playwright test --list --config <config> <file>
```
