---
name: qwik-code-review
description: Use when reviewing a QwikDev/qwik pull request, or a branch before its PR, for its purpose, correctness, tests, performance and public API, or when checking whether a change makes Qwik slower or bigger.
---

# Qwik Code Review

Load the `qwik-prose` and `qwik-test-coverage` skills now.

- **Unless you are a sub-agent, start one for the review** when you can, with `effort: xhigh`: it doesn't share
  your assumptions. Give it the issue and the branch, not your reasons. It only reports: on the user's own
  branch, you then fix what the review finds.
- **Look for what the change breaks.** The author already checked that it works.
- **Run the same steps on `main` and on the PR,** and report both results. When you only read the code, say so
  on that finding.
- **Skip a section** that the diff can't touch, such as Measuring for a docs change.
- **Read an outside contributor's whole diff before you run any of it,** with its configs, scripts and tests:
  they run with the user's access, from the install on.
- **Then check it out in its own worktree,** which this command also installs and builds:
  `git fetch origin pull/<n>/head:pr-<n> && pnpm worktree add pr-<n>`.
- **Leave out** what the linters or an open comment already say. A problem that `main` has too, security
  included, goes where the Issue First section of the `qwik-pull-request` skill says, unless the PR claims to fix
  it.

## 1. Purpose

Before you look at the code, read the issue with its comments, then the PR description and the earlier
reviews. When an answer is no, report it first: the rest of the code may change.

- **Is it fixed at its cause?** A guard where the problem shows leaves the other callers broken. Look for
  them.
- **Is it the simplest way?** Look for a helper, an option or a web API that already does it.
- **Does the goal need every part?** The rest goes in its own PR, above all what changes the behavior of every
  app.

## 2. Correctness

Write the lists and the grid of the Coverage section of the `qwik-test-coverage` skill before you open the PR's
tests. Then look in the diff for these, which past PRs got wrong:

| In the diff                                   | Ask                                                                                                                                |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A wait: a request, a bundle, a promise        | What if it fails, never ends or redirects to itself? Does the retry stop? Does a loading flag stay on?                             |
| Work that can start twice                     | What if the second click, navigation or run starts before the first ends? Does the first one's result or cleanup reach the second? |
| State that outlives a call                    | What if a page has two containers, or a server two requests? Who clears it? Can requests make it grow forever?                     |
| A pattern that matches files or names         | What else does it match, such as an app's own file? What does it miss, such as Windows, or npm, Yarn or Bun instead of pnpm?       |
| A line that the PR removes, moves or rewrites | Why was it there? `git log -S '<line>'` finds the commit, and the bug that it fixed                                                |

## 3. Each Package

Once the purpose holds, and before the tests, load the skill of each package that the diff touches. Go through
its Review section when it has one: what breaks there, and what makes it slower or bigger. Then measure what the
diff can change.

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

## 4. Tests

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

## 5. What Ships

- **Public API:** each new export, option and default is needed for the goal, since removing it later is a
  breaking change.
- **An app that works today still works,** even when it customizes its Vite config, or the changeset is `major`
  and says what to write instead.
- **JSDoc, docs and changeset** follow the Public API, Docs and Changeset sections of the `qwik-pull-request`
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
