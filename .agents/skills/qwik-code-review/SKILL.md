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
  included, goes where the Issue First section of the `qwik-pull-request` skill says.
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

- **Without the fix, the new tests fail,** each for the expected reason. Name those that pass anyway. Rebuild
  first when they read the build:

  ```bash
  git diff origin/main...HEAD -- <source files> | git apply -R
  pnpm vitest run <test file>
  git restore <source files>
  ```

- **Each cell of your grid with no test:** run it in a throwaway test. When it fails, it's a finding. When it
  passes and matters, list it under Tests to add.
- **Each test or snapshot that the PR removes, loosens or updates:** the goal explains why.
- **The tests themselves:** follow the Review section of the `qwik-test-coverage` skill.

## 4. Performance

Measure when the change adds code that every page loads, or runs on each render, signal read, event, request,
serialized value or route. The Levels section of the `qwik-test-coverage` skill names the command for each cost.

- **Compare `main` and the PR on the same machine,** by turns, several times each. A difference smaller than the
  one between two runs of `main` is noise.
- **`pnpm test.bench` can pass on a slowdown:** it lets a scenario take 1.5 to 3 times as long as the stored
  result. Compare the `factor` that it prints for each scenario on `main` and on the PR.
- **Grow the input,** such as 10 then 1,000 rows, routes or listeners. Time that grows faster than the input is
  a finding.
- **Count the requests** of one click, of a hover repeated ten times, and of a page left offline.
- **Who pays?** What few apps use stays out of the others' bundles, and of code that runs all the time: behind an
  experimental flag or `isDev`, or in a function that tree-shaking can remove.
- **What does it cost elsewhere?** Fewer requests can mean more code, and a faster first click a slower FCP. Put
  every number that moves in one table. When some get worse, the user decides.
- **Find the cause before you suggest a fix.** Profile it, such as with `node --cpu-prof`, then measure your fix
  too.

## 5. What Ships

- **Public API:** each new export, option and default is needed for the goal, since removing it later is a
  breaking change.
- **An app that works today still works,** or the changeset is `major` and says what to write instead.
- **Changeset, JSDoc and docs** follow the Public API and the Changeset sections of the `qwik-pull-request`
  skill. Run the code samples, and check each claim against the code.
- **Nothing unrelated:** no comment, test or lockfile change that the goal doesn't explain.

## 6. The Review

First try to prove each finding wrong: read the callers, the guards before it and the tests. Drop those that
don't hold. Then give the user the review, with what hurts end-users or developers most first:

```md
// The direction, then what you ran and what you didn't
X is the right fix, because of Y. I built `<commit>` and ran Z. I didn't try Z'.

## To fix before merging

1. **When A, `API` / logic X does Y.** On `main`, it does Z. `file.ts:12` // then the steps or the failing test, and a fix

## Smaller points

## Tests to add

[test trees]
```

When the review is for someone else's PR, also save it on GitHub as a pending review, which only the user sees
until they submit it. Write each inline comment as the A Review Comment section of the `qwik-prose` skill says:

```bash
# without an `event`, the review stays pending
gh api repos/QwikDev/qwik/pulls/<n>/reviews --input - <<'JSON'
{ "body": "X", "comments": [{ "path": "file.ts", "line": 12, "side": "RIGHT", "body": "Y" }] }
JSON
```

- **Submitting it, approving and requesting changes** are the user's to do, or to ask for.
- **After a new push,** review what changed since your last review, and check each of your points again.
