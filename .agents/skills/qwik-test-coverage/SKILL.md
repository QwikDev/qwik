---
name: qwik-test-coverage
description: Use when planning, writing, naming, grouping or reviewing tests in the Qwik repo, including picking a test's level, covering a feature's UX and DX flows, and writing describe and test titles.
---

# Qwik Test Coverage

Use this skill to decide what to test, at which level, and how to name and group the tests. The words
come from `.agents/glossary/`. `AGENTS.md` keeps the test-first workflow, `qwik-plan` keeps the
test-tree notation (`✓ + ~ -`), and `qwik-e2e` keeps how to run the e2e suites.

New tests follow this skill. Existing tests keep their names for now.

## Steps

Test names come first, in the plan, before any test body (`AGENTS.md`, Test Driven Development).

### While planning

1. **List the flows.** Write down the UX flows and the DX/AX flows the change touches.
   Walk the list under Categories and mark each one N/A or list its tests.
2. **Pick each test's level** (see Levels).
3. **Settle the fixture's words.** Reuse an existing fixture when one fits: read its routes,
   layouts and components, and note each route's path and title, each `<Link>` and button label,
   and which layouts the routes share. For a new fixture, decide those same things now. The names
   use these words, never the test's constants (`TO_DATA`, `FROM.off`). Rename a reused fixture's
   pointers, such as `/a/` or 'Page b', to the form under Words.
4. **Group the tests** (see Grouping): the paths, the axes, the grid, then the tree. Only then word
   the titles in GIVEN / WHEN / THEN (see Titles), and run the Checks that need no body.
   Existing tests are regrouped too: their files' order is history, not a design.
5. **Check for duplicates.** Two tests with the same GIVEN, WHEN and THEN are one test, even on
   different fixtures: keep one. When an e2e test repeats a unit or spec test, keep the lower one.

### While writing the tests

6. **Build the fixture to match the names:** the same paths, titles, labels and layouts. If the
   fixture has to differ, rename the tests in the same change.
7. **Write each body to do what its title says,** and see it fail before the fix.
8. **Check each title against its body:** every step it names happens, and every quoted label is
   in a locator.

## Titles

Every `describe` and test title starts with GIVEN, WHEN or THEN, in that order along the path.

- **GIVEN** says what exists before the test acts: the nouns (the routes, the user, the data, the
  server), and what each one is or always does. Nothing happens yet:
  ``GIVEN `/settings/`, whose `onGet` redirects guests to `/login/` ``. Name every piece the tests below
  need. A GIVEN that only groups others, such as ``GIVEN routes whose `onGet` redirects``, leaves the
  pieces to its children.
  - **Say how many there are, and separate the items with semicolons**: one item per route, layout or
    user, followed by what belongs to it. Write
    ``GIVEN two routes: `/A/`, with no `routeLoader$`; `/B/`, with a streamed one``. In
    ``GIVEN `/A/` and `/B/`, a route with a streamed `routeLoader$` ``, the reader can't tell whether
    that is two routes or three.
  - **List only what an outcome below depends on.** If the reader would ask why a piece is there, say
    what it's for or leave it out.
- **WHEN** says who does what. Start with who or what acts, then the verb: the user, the server, a
  request, a code call (`nav()` runs). A state may follow with "and", to say at which moment:
  ``WHEN the user navigates to `/B/` and its `index.tsx` bundle is in-flight``. WHENs nest in time order.
- To tell them apart, ask: did something just happen? If not, it's a GIVEN:
  ``GIVEN `/sign-out/`, an endpoint``, not `WHEN the route is an endpoint`.
- **THEN** is what the reader sees or gets, in the present tense: `THEN the panel opens`, not
  `THEN the panel should open`. It appears once, in the test title. Several outcomes go in the
  order they happen: ``THEN the URL returns to `/A/`, the action runs there, and `/B/` never renders``.
- A GIVEN never follows a WHEN. A state that matters later goes in the GIVEN above, or on the noun:
  ``WHEN the user hovers the `<Link>` to `/account/`, which sets no `cacheControl()` ``.
- There is no AND keyword. A child `describe` starts with GIVEN or WHEN again; the nesting already
  says "and". A lowercase "and" inside a part is plain prose.
- A test title holds the whole chain when no `describe` shares a part of it:
  `GIVEN … WHEN … THEN …`.
- A second WHEN after a THEN is a second step: `THEN …; WHEN … THEN …`. In e2e tests keep it in one
  test, with one `test.step` per pair. Elsewhere, split it into two tests.
- The top `describe`s may name a kind (`SPA`) or the subject without a keyword: the function in a unit file
  (`describe('fetchRouteData')`), or an existing suite name. Unit tests may leave out the WHEN when
  it is a plain call of that function:
  `GIVEN the path //evil.test/ on https://site.test THEN it asks https://site.test//evil.test/q-route.json`.

## Grouping

The tree must show, on its own, what the feature does, which cases are covered and which are missing.
Group by behavior, never by fixture, helper or the order the tests were written in. Do it before
wording a single title:

1. **Write each test as a path:** the start state, each event in the order it happens, the outcome.
   Name each route by its part in that path: `/A/` is the start, `/B/` the first destination, `/C/`
   the next. The same part gets the same letter in every test.
2. **Merge equal starts.** Tests whose paths begin with the same event share one `describe` for it.
   Two blocks that open with the same event under one GIVEN are one block. Write one GIVEN per
   context, with its events below. Keep two GIVENs only when the outcome depends on the difference:
   the same event may then sit under both. Otherwise widen one, and build one fixture for it:
   ``GIVEN `/A/`, `/B/` and `/C/`, which share a layout``.
3. **One axis per level.** The children of a `describe` differ by one thing: the stage the first
   event is in, the second event, or how a request answers. Name that axis in a word or two. If you
   can't, or if two things differ, regroup or add a level.
4. **Draw the grid.** Put the two main axes in a table, one test per cell. An empty cell is a missing
   test, or says why it can't differ. Two tests in one cell are duplicates: keep one.
5. **Critical path first.** Open with the flow the feature exists for: the most important part of its
   code, and of the UX or DX/AX flow it serves. Then come its variants, then failures, then edge
   cases. The stages of one event stay in the order they happen.
6. **Read the `describe` lines alone.** Without the tests, they must read as an outline of the
   feature. A reader who looks for a case must find one place for it, not two.

The grid of a second event during a navigation, and the tree it gives:

| Second event        | `index.tsx` bundle is in-flight | components' bundles are in-flight |
| ------------------- | ------------------------------- | --------------------------------- |
| navigating to `/C/` | only `/C/` renders              | only `/C/` renders                |
| Back button         | `/A/` stays                     | `/A/` renders                     |

```
describe("GIVEN `/A/`, `/B/` and `/C/`, which share a layout")
  describe("WHEN the user navigates from `/A/` to `/B/`")
    + THEN `/B/` renders
    describe("WHEN its `index.tsx` bundle is in-flight")
      + WHEN the user navigates to `/C/` THEN only `/C/` renders
      + WHEN the user presses the browser's Back button THEN `/A/` stays
    describe("WHEN its components' bundles are in-flight")
      + WHEN the user navigates to `/C/` THEN only `/C/` renders
      + WHEN the user presses the browser's Back button THEN `/A/` renders
```

Within that tree:

- **Shared context goes as high as it holds.** What holds for every test of the file goes in a top
  block, and nothing below repeats it, in the same words or implied: under `SPA`, a user navigates,
  they don't start an SPA navigation. The file name says only the subject: `navigation.e2e.ts`,
  whose top block is `SPA`, not `spa-navigation.e2e.ts`.
- **Kinds get a block without GIVEN:** `SPA + MPA` for the tests both share, `SPA`, `MPA`. A shared
  test runs once per kind, with the kind in its title, so share only what each kind could break on
  its own. A test that no kind affects stays outside them and runs once.
- **Siblings exclude each other:** `GIVEN its first item is disabled` and
  `GIVEN no item is disabled`; ``WHEN the `q-route.json` request is aborted`` and
  ``WHEN the `q-route.json` request answers``. Kind blocks are the one exception.
- **A `describe` holds two or more tests.**
- **The code follows the tree:** the setup a `describe` names lives in it, as a helper, a
  `beforeEach` or a `test.use`. When the code's setup suggests another grouping, change the setup.

## Words

Use the reader's words: e2e titles use what the user sees and Qwik's public API; unit titles use
the code's own names. `.agents/glossary/` picks the word for each concept, and its `README.md` says
how to look a word up and how to choose one: say `q-route.json`, not "route check"; "route", not
"page"; `usePreventNavigate$`, not "guard".

When the user or a review corrects a word in a title, update its glossary entry in the same turn, as
the `qwik-maintenance` skill says.

- **Routes**: always write a route as its path, with its slashes and in backticks: `/order/7/`, `/A/`,
  `/Home/`, never "route A", "Home" or "the home route". URLs, search params and hashes go in
  backticks too: `?sort=new`. Leave out the test app's base path (`/qwikrouter-test/…`).
- **Concrete or abstract**: ask whether the outcome would be the same with any other thing of its
  kind.
  - **No: use a concrete name.** What the thing is or does drives the outcome (`/sign-in/`
    redirects signed-in users, `'Sign out'` is an endpoint), several things play different parts
    (the product's blocking loader, the recommendations' streamed one), or the test follows a flow
    users know, such as a sign-in or a form.
  - **Yes: use a letter** (see Pointers). The thing is only another route, loader or component: the
    one clicked second, a member of a chain or a loop. A concrete name would then raise a question
    the title doesn't answer: in `/to-small/` or `/from/off/`, why small, and what is off?
  - **A concrete name explains itself.** `/login/` and `/invoice/1/` say why they are there. If the
    reader has to ask why it has that name (`/loader-navigation/`, `/pretty-cached/`, or `/42/` beside
    `/child/`), use a letter.
  - When a single property matters, put it in words on the letter, not `/to-data/`:
    ``/B/, whose blocking `routeLoader$` has not answered``.
  - Keep one style per fixture. Among concrete routes, one that is only "another route" gets a
    concrete name too: `/item/1/`.
- **Pointers**: a pointer is a capital letter wherever it shows: a short name, a path, a label or a
  value. Write `/A/`, `'Page B'` and `layout A`, not `/a/`, `'Page b'` or `layout a`,
  and build the fixture with the same names. When a shared fixture's path must stay and would raise
  a question, leave it out of the title: the body has it. How many dimensions the pointers differ
  by sets their form, and the top GIVEN says what each part stands for:
  - one dimension, a capital letter: `A`, `B`, `C`;
  - two, a capital letter and a number: `A1`, `A2`, `B1`, as in
    ``GIVEN layouts A and B, with `/A1/` and `/A2/` under A, and `/B1/` under B``;
  - three, a capital letter, a number and a decimal: `A1.1`, `A1.2`, `A2.1`.

  Two URLs of one dynamic route keep its shape: `/B/1/` and `/B/2/`, from `/B/[id]/`.

- **Ids**: a name that stands for a record a real app would number, such as an order, an item or a
  product, stays a number, as its URL would: `/order/7/`, `'Order 7'`. The number tells the reader
  that the segment is a param of a dynamic route.
- **Code names**: put every name the code defines in backticks, as the code writes it: API names
  (`<Link>`, `routeLoader$`), functions and members (`nav()`, `isNavigating`), constants and
  literals (`{ r: '/login/' }`, `search: []`), and attributes, headers, events and file names
  (`data-navigating`, `Cache-Control: no-store`, `beforeunload`, `q-route.json`). In unit tests
  that covers the ids and string values of the test's own objects. Labels, pointers that aren't
  routes and status codes stay plain: ``WHEN the user hovers the `<Link>` to `/order/7/`, then clicks 'Save'``.
- **Possessives**: write `its components' bundles`, not `the bundles of its components`, and
  ``the layout's `q-loader` request``, not ``the `q-loader` request of the layout``. Keep "of" or
  "for" after a path: ``the bundles of `/order/7/` ``.
- **Layouts**: when an outcome depends on them, the top GIVEN says which layout the routes share:
  ``GIVEN `/A/`, which shares only the root layout with `/B/` and `/C/` ``.
- **Labels**: quote on-page labels and text exactly as the locator spells them, in single quotes:
  `'Save this page'`, `'Order 7'`. Never put a double quote in a title: Prettier then wraps the
  title in double quotes, and no quote needs a backslash. Quote only short names. When a label is a
  description, such as 'To a page with a routeLoader$', name the route it opens. When a button exists
  only for the test, such as 'Refresh shared', say what the click does instead:
  ``WHEN the user refetches the layout's `routeLoader$` ``.
- **Browser controls**: `the browser's Back button`, `the browser's Forward button`, without
  quotes. Quotes mean a label on the page.
- **Navigation**: write ``WHEN the user navigates to `/B/` ``.
  Leave out which `<Link>` or label is clicked. Name the trigger only where the outcome depends on
  it: a hover before the click, `nav()`, the browser's Back button, a `<Form>` submit.
- **Avoid**: internal nicknames (`guard` for `usePreventNavigate$`, `settle`, `prepared page`,
  `posts` for a submit), test constants and ids, issue numbers (git history leads from a test to
  its PR and issue), and vague words (`works`, `handles`, `correctly`, `properly`). No hydration
  words (the `qwik-docs` skill).
- **Precision**: give the values the reader can check (a path, a label, a status, a header). Leave
  out what they can't see (hashes, internal ids).

## Loops

- The varying part sits in a GIVEN or a WHEN and shows in the title:
  `` WHEN the layout answers $body THEN it rejects with `InvalidLoaderResponse` ``.
- Vitest: use `test.for` or `describe.for` with `$name` placeholders. A `$` followed by a letter, a
  digit, `$` or `.` is read as a placeholder: `server$.x` prints as `serverundefined`.
- Playwright: put the variant in the title. Playwright stops the run when two tests in a file share
  a title path. Join the title's parts with `+`: in a template literal, each backtick of a code
  name would need a backslash.
- Cases that test different rules are separate tests, not one loop.

## Levels

Test at the lowest level that can see the behavior, and put unit and spec tests next to the code
they test.

| Level                                                  | Use for                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Unit (`*.unit.ts`)                                     | pure logic, parsers, request handlers, router state                              |
| Spec (`*.spec.tsx` with `ssrRenderToDom`, `domRender`) | rendering, signals, tasks, resume, serialization                                 |
| Vitest over HTTP or build output                       | SSR output, headers, SSG files, bundle contents                                  |
| E2E (`*.e2e.ts`)                                       | real-browser behavior: navigation, history, network timing, chunk loading, focus |

E2E tests cost the most. CI runs each `e2e/qwik-e2e` test in 6 setups: the TS optimizer on Ubuntu
Chromium, Ubuntu Firefox, macOS WebKit and Windows Chromium, and the Rust optimizer on Ubuntu
Chromium and Firefox.

- Add an e2e test only for what a lower level can't see.
- With the same setup and use case as an existing test, add the check to that test.
- One UX flow per test, its stages in `test.step`.
- Run a variant (MPA and SPA navigation, JavaScript on and off) only where its outcome can differ.
- Edge cases of a flow go down to unit or spec tests; the e2e test keeps the critical path.

What a change must cover, whatever the level:

- Serialization, resume, streaming or a loader protocol: test both the writer and the reader.
- Compatibility behavior: test both the current API and the deprecated one it still accepts.
- Rust optimizer transforms: use the optimizer's fixtures and snapshots.

## Categories

Walk this list for every feature, and mark each one N/A or list its tests.

- UX: navigation, history (Back, Forward), forms and actions, loading states, errors, slow or no
  network, accessibility, keyboard.
- DX: types, error and warning messages, dev server, build output and size, SSR and streaming,
  serialization.

Tag each e2e test with the categories it covers, in Playwright's `tag` option:
`test('WHEN … THEN …', { tag: ['@history', '@network'] }, …)`. The tags and what each one means
are in `eslint-rules/test-conventions/tags.mjs`; lint rejects any other. `@cross-browser` marks a
test whose outcome can depend on the browser engine or the OS. Unit and spec tests take no tags:
Vitest throws on a tag its config doesn't declare.

Type assertions (`expectTypeOf`) don't fail in `vitest run`, `tsc.check` or `build.core.dev`. Check
them with `tsc -p packages/qwik/tsconfig.json --noEmit`, or the router's tsconfig.

## Checks

On the planned tree:

- Each joined path reads as one sentence: GIVEN, then WHEN, then THEN.
- Siblings whose first three words match: nest the shared part, unless they exclude each other.
- Every `describe` passes the Grouping rules: no two blocks under one GIVEN open with the same event,
  each level has one axis, and each empty cell of the grid has a test or a reason.

Once the bodies exist:

- `pnpm lint.eslint` runs the rules in `eslint-rules/test-conventions/` on every title that starts
  with GIVEN, WHEN or THEN. It fails on keywords out of order, a test with no THEN, and words to
  avoid. It warns on siblings that start alike, since some of them exclude each other.
- Print the tree the runner sees and read it again: `pnpm vitest list --no-static-parse <file>`,
  or `pnpm playwright test --list --config <config> <file>`.

## Example

```ts
test.describe('SPA', () => {
  test.describe('GIVEN `/A/`, `/B/`, `/C/` and `/D/`, which share a layout', () => {
    test.describe('WHEN the user navigates from `/A/` to `/B/`', () => {
      test('THEN `/B/` renders in 1 round trip', async ({ page }) => {});
      test.describe('WHEN its blocking `routeLoader$` has not answered', () => {
        test.describe('WHEN the user navigates to `/C/`', () => {
          test('THEN only `/C/` renders, even once the `routeLoader$` answers', async ({
            page,
          }) => {});
          test('WHEN the user navigates to `/D/` before the bundles of `/C/` arrive THEN only `/D/` renders', async ({
            page,
          }) => {});
        });
        test("WHEN the user presses the browser's Back button THEN only `/A/` renders", async ({
          page,
        }) => {});
      });
    });
  });
});
```

| Before                                                                                             | After                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `describe('no answer')` › `keeps the current page when a blocking loader gets no answer: …`        | ``describe("GIVEN `/product/`, with a blocking `routeLoader$`")`` › ``WHEN the user navigates to `/product/` and its `q-loader` request is aborted THEN `/Home/` stays`` |
| `describe('prefetch')` › `a click shares the pending route check and blocking loader from a hover` | ``describe('WHEN the user hovers the `<Link>` to `/account/`')`` › `WHEN they click it before the hover's requests answer THEN the click sends neither again`            |
| ``describe('GIVEN `/A/`, …')`` beside ``describe('GIVEN `/A/`, … and `/C/`')``                     | one ``describe('GIVEN `/A/`, which shares its layout with `/B/` and `/C/`')``                                                                                            |
| `describe('regression')` › `it('#5782')`                                                           | `GIVEN a signal that holds another signal WHEN a task swaps the inner signal THEN the parent and the child show the new value`                                           |
| `WHEN the route is an endpoint`                                                                    | ``GIVEN `/sign-out/`, an endpoint that signs the user out``                                                                                                              |
| `WHEN Back is pressed`, `WHEN 'To a page with a routeLoader$' is clicked`                          | `WHEN the user presses the browser's Back button`, `` WHEN the user navigates to `/product/` ``                                                                          |
