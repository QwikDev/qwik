---
name: qwik-pull-request
description: Use when opening, updating, pushing to or stacking a QwikDev/qwik pull request, fixing its review comments, running its checks, adding its changeset, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Load the `qwik-prose` skill now.

## Before You Open The PR

### Issue First

- **A maintainer's `P1`, `P2` or `P3` PR** starts from an issue that holds the why. Load the `qwik-issues`
  skill to reuse one or open one. When the PR fixes a case that the issue doesn't show, add it to the
  issue's Reproduction.
- **A `P4` PR** doesn't need one.
- **When you find another problem along the way,** list it in the PR's Out of Scope. Also add it as a comment
  on the PR's issue, or file an issue of its own if it's unrelated.
- **A security problem:** stop and follow the Security Problems section of the `qwik-issues` skill.

### Outside Contributors

When their change would be `P1` or `P2` by the PR lines of `.github/priority-labels.md`, warn them before
starting the work, and open the PR only if they still want it:

```md
The team will likely close or redo this PR. Do you want me to draft an issue instead?
```

### Self-Review

Once the change is done, review your branch with the `qwik-code-review` skill, and fix what you find before you
run the checks. When you can start a sub-agent, have it do the review, since it doesn't share your assumptions:
give it the issue and the branch, not your reasons. It only reports, and you fix.

### Checks

```bash
# for type-level verification when no focused test covers the change
pnpm tsc.check

# Lint and check formatting, as CI's Lint Package job does; it needs the built ESLint plugin
pnpm build.eslint
pnpm lint

# update the API reports; never edit an `*.api.md` file by hand
pnpm api.update

# Verify the build passes
pnpm build.core

# Verify unit tests pass
pnpm test.unit

# Verify the E2Es pass
pnpm test.e2e.chromium

# In case of html output change, update the ssg snapshot
pnpm test.e2e.router.ssg.update

# In case of a new feature, run the test.bench
pnpm test.bench

# In case of qwikloader changes
pnpm vitest packages/qwik/src/qwikloader.unit.ts -u
```

If any of those fail, fix and push your changes. When your change can't have caused the failure, load the
`qwik-flaky-tests` skill.

### Public API

When you add or change a public export or one of its options, describe it in its JSDoc, which becomes its
API docs page:

````ts
/**
 * Does Y when A. // one sentence on what developers get, then what they must know to use it
 *
 * ### Example
 *
 * ```tsx
 * codeSnippet;
 * ```
 *
 * @public
 */
````

### Docs

When a change makes a docs page wrong, even one that explains internals, or adds a public API, update the
page or add one, following the `qwik-docs` skill. Search `packages/docs` for the old behavior.

### Changeset

When a change affects published packages, add a changeset under `.changeset/`, one per patch, minor or major
change. Its header names each package that the change affects. Write one or two short sentences, never the
internals:

```md
---
'@qwik.dev/core': patch
---

// patch, for a bug: what went wrong, not how you fixed it
fix: `API` X no longer does Y when A
```

```md
---
'@qwik.dev/core': minor
---

// minor, for a feature
feat: `API` X does Y, so developers can do Z
```

```md
---
'@qwik.dev/core': major
---

// major, for what breaks a public API: what to write instead
BREAKING: `API` X is gone, use `API` Y instead
```

## Description

Fill `.github/PULL_REQUEST_TEMPLATE.md` with the templates below and those of
[points-to-review.md](../qwik-prose/references/points-to-review.md): read it in full now, then go through the
diff for what fits it. Keep the order of the sections. Rewrite the whole description each time the PR changes;
never append to it.

Open the PR as a draft, with `gh pr create --draft`. The user marks it ready once they have read it.

### Summary

One sentence each. Always write the goal: reviewers judge what is in scope by it. Copy it from the plan when
there is one. Leave out 🤔, ⚠️ and Out of scope when there are none, Core size when it changes by 250 bytes
or less, and the table when the PR doesn't rest on a measurement, such as a flaky test's failures.

```md
- **Issue:** When A, `API` / logic X does Y because of Z.
- **Goal:** fix #1234 // only when the PR addresses it in full, otherwise: When A, end-users/developers can do X.
- **Change:** `API` / logic X now does Y' instead.
- 🤔 **To confirm:** When B, it does X'.
- ⚠️ **Risks:** When C, it could do Z'.
- **Out of scope:** `API` / logic X still does Y when Z.

**Core size:** X -> Y bytes // `core_json brotli` in CI's `E2E Tests (ts, ubuntu-latest, chromium, …)` logs, on `main` and on the PR

|        | before | after |
| ------ | ------ | ----- |
| Case A | X      | Y     |

Measured with `command`.
```

When the PR fixes several issues, or goes further than the one it fixes, list them under the goal. Repeat
`fix` on each line: GitHub closes only the issues that have the keyword right before their number. Leave out
an issue that the PR only touches: it would close on merge.

```md
- **Goal:** When A, end-users/developers can do X. // leave the sentence out when the issues say it all
  - fix #1234
  - fix #2345
```

### Changes

Leave it out when the PR makes a single change, which the Summary already says. Otherwise, go through
the commits: each fix and feature that the reader would notice has its line, even when the Summary
names it. Then read the diff for results that no commit names, and add them.

```md
The commits are easier to review one by one. // only when there are many

// Fixes and features first, then refactors

- **`API` X**
  - **`option`** (new): does Y.
  - **Case A:** does Y instead of Z.
- **Logic X':** does Y' instead of Z'.
- **Refactors:** X does Y and Z in one place.
```

### Test Trees

Write the trees as the Tree section of the `qwik-test-coverage` skill says, with their code fences, into a
file. List only the tests that the PR adds, changes or removes, and keep "(today, X)" only on those marked
❌. This turns the trees into HTML that folds on GitHub:

```bash
node .agents/skills/qwik-pull-request/scripts/test-tree.mjs trees.md
```

Paste what it prints under Tests, with a blank line before and after it. Don't write the HTML by hand.

```md
The new tests fail on `main`, except X. // only when the PR fixes something

[test trees]
```

- **When the description would pass 60,000 characters,** post the trees as the PR's first comment, and link
  it from Tests. GitHub caps each one at 65,536. Later, edit that comment rather than posting a new one.
- **When the trees alone pass 60,000,** split them across several comments, by test file.

## Assignee And Priority

For maintainers only:

- **When you open the PR,** add `--assignee @me`, and label it as the `qwik-triage` skill says.
- **When you update the description,** check that its priority still fits, and run
  `gh pr edit --add-assignee @me` if nobody is assigned.

## Updating The PR

- **Before you push,** run `gh pr view`. When the PR is merged, start a new branch from the latest `main`.
- **Force-push** only the user's own branch, with `--force-with-lease=<branch>:<old sha>`. Do it without asking
  only for a small fix-up or an amend. Ask before you squash, split or reorder commits.
- **After a big refactor of the PR,** such as another way to fix the issue, do the Self-Review section again
  before you push.
- **After a rebase or a merge of `main`,** resolve the conflicts and push without running the tests: CI does.
  Then fix what it reports.
- **Once CI is green,** look for the tests that only passed on a retry, and load the `qwik-flaky-tests` skill for
  them:

  ```bash
  gh api repos/QwikDev/qwik/actions/runs/<run-id>/logs > /tmp/ci.zip && unzip -p /tmp/ci.zip | sed -n '/[0-9] flaky/,/[0-9] passed/p'
  ```

### Review Comments

- **To fix one,** add a commit on top, and never amend or force-push it, so the reviewer sees only what changed.
  Reply with a link to the commit, and the tests you added, changed or removed, as a tree.
- **When one asks for the opposite of what the user decided, or you see a better way to fix it,** don't change
  the code. Tell the user, and wait for their answer.

### Stacked PRs

For maintainers only, since GitHub doesn't support stacks across forks:

- **Use the `gh stack` extension** (`link`, `unstack`, `rebase`), and never edit a base by hand.
- **Put the foundation first,** so that each PR builds only on the ones below it. A PR that applies without them
  goes in its own stack.
