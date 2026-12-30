---
name: qwik-code-review
description: Use when reviewing a QwikDev/qwik pull request, or a branch before its PR, for its purpose, correctness, tests, performance and public API, or when checking whether a change makes Qwik slower or bigger.
---

# Qwik Code Review

Load the `qwik-prose` and `qwik-test-coverage` skills now.

- **Look for what the change breaks.** The author already checked that it works.
- **Run the same steps on `main` and on the PR,** and report both results. When you only read the code, say so
  on that finding.
- **Skip a section** that the diff can't touch, such as Performance for a docs change.
- **Read an outside contributor's whole diff before you run any of it,** with its configs, scripts and tests:
  they run with the user's access, from the install on.
- **Then check it out in its own worktree,** which this command also installs and builds:
  `git fetch origin pull/<n>/head:pr-<n> && pnpm worktree add pr-<n>`.
- **Leave out** what the linters or an open comment already say. A problem that `main` has too, security
  included, goes where the Issue First section of the `qwik-pull-request` skill says, unless the PR claims to fix
  it.
- **On the user's own branch,** fix what you find instead of writing a review.

## 1. Purpose

Read the issue, the description and the earlier reviews. When an answer is no, report it first: the rest of
the code may change.

- **Is the problem real?** The issue's reproduction fails on `main`, and only uses public APIs as documented.
- **Is it fixed at its cause?** A guard where the problem shows leaves the other callers broken. Look for
  them.
- **Is it the simplest way?** Look for a helper, an option or a web API that already does it.
- **Does the goal need every part?** The rest goes in its own PR, above all what changes the behavior of every
  app.

## 2. Correctness

Write the lists and the grid of the Coverage section of the `qwik-test-coverage` skill before you open the PR's
tests. Then look in the diff for these, which past PRs got wrong:

| In the diff                                   | Ask                                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A wait: a request, a bundle, a promise        | What if it fails, never ends or redirects to itself? Does the retry stop? Does a flag such as `isNavigating` stay on?                      |
| Work that can start twice                     | What if the second click, navigation or run starts before the first ends? Does the first one's result or cleanup reach the second?         |
| State that outlives a call                    | What if a page has two containers, or a server two requests? Who clears it? Can requests make it grow forever?                             |
| A key, name or path computed in two places    | Do build and runtime, server and client, SSG and Router share one function? Try non-ASCII, `%20`, upper case, a base path, `trailingSlash` |
| A pattern that matches files or names         | What else does it match, such as an app's own file? What does it miss, such as Windows, or npm, Yarn or Bun instead of pnpm?               |
| An option, or a default that changes          | Does a test run each value? What happens to an app that upgrades without setting it, or that customizes its Vite config?                   |
| A file that browsers or CDNs cache            | Does its name change with its content? After a deploy, what does a tab still on the old build do?                                          |
| Rendering                                     | Is it the same after SSR and resume, on a client render, with SSG, in dev and in production?                                               |
| A line that the PR removes, moves or rewrites | Why was it there? `git log -S '<line>'` finds the commit, and the bug that it fixed                                                        |

## 3. Tests

- **Without the fix, the new tests fail,** each for the expected reason. Name those that pass anyway. On your
  own branch, commit first, since `git restore` drops what isn't committed:

  ```bash
  git diff origin/main...HEAD -- <source files> | git apply -R &&
    # when the test reads the build, rebuild here, and again after the restore
    pnpm vitest run <test file> # or its suite's command, from the `qwik-e2e` skill
  git restore <source files>
  ```

- **Each cell of your grid with no test:** run it in a throwaway test. When it fails, it's a finding. When it
  passes and matters, list it under Tests to add.
- **Each test or snapshot that the PR removes, loosens or updates:** the goal explains why.
- **The tests themselves:** follow the Review section of the `qwik-test-coverage` skill.

## 4. Performance

Go through the sub-sections that the diff touches, then measure as Measuring says.

### Reactivity

- **How much runs for one write?** Only what reads the changed value. Count the runs of each component,
  computed and task that the change can reach.
- **Does it run once?** Two writes in a row, or a computed that reads two signals that changed, still give one
  run.
- **Does what goes away unsubscribe?** Re-render, re-run, replace a signal and unmount 100 times: neither the
  subscriptions nor the memory may grow.
- **What does each node, signal or subscription cost?** In code that runs for each of them, look for a new
  array, `Set` or closure, a walk of the whole tree, and a costly check before a cheap one.
- **Can it make a long task?** Work that grows with the page or its state runs in slices.

### Data Fetching

- **Is there a waterfall?** Requests that don't need each other's answer start together. Hold each one with
  `holdRequest()`, and see which others wait for it: the `q-route.json` request, each `q-loader` request and
  the route's bundles.
- **Is anything fetched twice?** Hover a link ten times then click it, navigate between two pages of one
  layout, and submit an action. A prefetch and its navigation must send the same URL.
- **Does it fetch only what can have changed?** `search`, `eTag` and `cacheControl()` still avoid requests,
  and no page shows stale data.
- **What waits for the data?** A streamed loader holds back only what reads it.

### Preloading

- **Is there a waterfall?** The Preloader e2e section of the `qwik-e2e` skill says how many round trips a
  click may take. Look for code that the bundle graph can't link to the click, such as a QRL passed as a prop,
  or a computed that reads another one.
- **Does the prioritized queue go first?** What the click or the navigation needs never waits for an idle
  preload, even when it was already in the idle queue. Before that, no preload competes with the CSS or the
  LCP image.
- **Is there over-preloading?** Compare the chunks that `main` and the PR fetch, and name what runs each new
  one. The usual extra ones are the branch that doesn't render, the handlers of a component that just
  rendered, the page that the user left, and core on a page that never runs it.
- **Is there under-preloading?** A warm click sends no request.

### SSR

- **What holds back the stream?** Whatever the server waits for before its first bytes delays the FCP.
- **What does each row cost?** Render 10 then 1,000 rows, and compare the SSR time.
- **Is it computed on each request?** What stays the same for a whole build is computed once.

### Bytes

Count what goes over the wire, compressed: on the first load, on an SPA navigation, and on a second visit.

- **JS: who pays?** What few apps use stays out of the others' bundles: behind an experimental flag or
  `isDev`.
- **JS: what does a new import bring?** Look in the client build for server code, the serializer or a whole
  dependency.
- **JS: how is it split?** A chunk that every page loads holds only what every page runs, and tiny chunks that
  always load together are one chunk.
- **HTML: what does each row add?** Compare 10 rows with 1,000, for the markup and for the serialized state.
  State that the browser never reads isn't serialized.
- **Data: what does each answer hold?** A `q-loader` or `server$` answer sends only what the page reads.
- **Is it compressed, and sent only once?** Check the `Content-Encoding` and `Cache-Control` headers of each
  new kind of response. What didn't change comes from the cache, or as a 304.

### Measuring

The Levels section of the `qwik-test-coverage` skill names the command for each cost.

- **Compare `main` and the PR on the same machine,** by turns, several times each. A difference smaller than
  the one between two runs of `main` is noise.
- **`pnpm test.bench` can pass on a slowdown:** it lets a scenario take 1.5 to 3 times as long as the stored
  result. Compare the `factor` that it prints for each scenario on `main` and on the PR.
- **Grow the input,** such as rows, listeners, or routes for a build. Time that grows faster than the input is
  a finding.
- **What does it cost elsewhere?** Fewer round trips can mean over-preloading, and a faster first click a
  slower FCP. Put every number that moves in one table. When some get worse, the user decides.
- **Find the cause before you suggest a fix.** Profile it, such as with `node --cpu-prof`, then measure your
  fix too.

## 5. What Ships

- **Public API:** each new export, option and default is needed for the goal, since removing it later is a
  breaking change.
- **An app that works today still works,** or the changeset is `major` and says what to write instead.
- **Changeset, JSDoc and docs** follow the Public API and the Changeset sections of the `qwik-pull-request`
  skill. Run the code samples, and check each claim against the code.
- **Nothing unrelated:** no comment, test or lockfile change that the goal doesn't explain.

## 6. The Review

First try to prove each finding wrong: read the callers, the guards before it and the tests. Drop those that
don't hold. Give each one the priority that its issue would have if the PR shipped as is, by the issue lines of
`.github/priority-labels.md`. A `P1` or a `P2` blocks the merge. Then give the user the review, with the most
urgent findings first:

```md
// The direction, then what you ran and what you didn't
X is the right fix, because of Y. I built `<commit>` and ran Z. I didn't try Z'.

## Findings

1. **`P2` When A, `API` / logic X does Y.** On `main`, it does Z. `file.ts:12` // then the steps or the failing test, and a fix

## Tests to add

[test trees]
```

When the review is for someone else's PR, also save it on GitHub as a pending review, which only the user sees
until they submit it. Write each inline comment as the A Review Comment section of the `qwik-prose` skill says:

```bash
# without an `event`, the review stays pending
gh api repos/QwikDev/qwik/pulls/<n>/reviews --input - <<'JSON'
{ "body": "X", "comments": [{ "path": "file.ts", "line": 12, "side": "RIGHT", "body": "**`P2`** Y" }] }
JSON
```

- **Submitting it, approving and requesting changes** are the user's to do, or to ask for.
- **After a new push,** review what changed since your last review, and check each of your points again.
