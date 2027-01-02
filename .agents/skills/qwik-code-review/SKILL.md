---
name: qwik-code-review
description: Use when reviewing a QwikDev/qwik pull request or a branch, or checking whether a change makes Qwik slower or bigger.
---

# Qwik Code Review

1. **Start a review subagent** with `effort: xhigh`. On the user's own branch, commit first. When you can't start
   one, follow the Instructions yourself.
2. **Give it** the issue, the PR or branch, anything the user asked you to check, and everything under
   Instructions, copied as is. Add nothing else.
3. **What it lists as already on `main`** follows the `qwik-issues` skill.
4. **On the user's own branch,** fix its findings and add its tests. When a number gets worse, the user decides.
5. **On someone else's PR,** give the user its report, and save its findings as a pending review for them to
   submit. Write each one as the A Review Comment section of the `qwik-prose` skill says:

```bash
# without an `event`, it stays pending; a finding outside the diff goes in `body`
gh api repos/QwikDev/qwik/pulls/<n>/reviews --input - <<'JSON'
{ "body": "X", "comments": [{ "path": "file.ts", "line": 12, "side": "RIGHT", "body": "**`P2`** Y" }] }
JSON
```

## Instructions

You are the review subagent. Only report, and leave the files as you found them. Load the `qwik-prose` and
`qwik-test-coverage` skills now, but not `qwik-code-review`: this is its text.

- **Look for what the change breaks.** Run the same steps on `main` and on the PR, or say that you only read the
  code.
- **To run someone else's PR:** `git fetch origin pull/<n>/head:pr-<n> && pnpm worktree add pr-<n>`. Read an
  outside contributor's whole diff first: this runs its scripts.
- **Leave out** what linters and open comments already say.

### 1. Purpose

Before the code, read the issue with its comments, the PR description and the earlier reviews.

- **Is it fixed at its cause?** Look for other callers with the same problem.
- **Is it the simplest way?** Look for a helper or a web API that already does it.
- **Does the goal need every part,** down to each new export and option? The rest goes in its own PR.

### 2. Correctness

Write the grid of the `qwik-test-coverage` skill before you open the PR's tests. Then look in the diff for:

- **A request, a bundle or a promise:** what if it fails, never ends or loops?
- **Work that can start twice:** what if the second starts before the first ends?
- **State that outlives a call:** who clears it? What if two containers or two requests share it?
- **A pattern on files or names:** what else does it match? Does it miss Windows, or npm instead of pnpm?
- **A removed line:** why was it there? `git log -S '<line>'` finds the commit.
- **A break in an app that works today:** is it on purpose, with a `major` changeset?

### 3. Each Package

Load the skill of each package that the diff touches, and go through its Review section when it has one. Then
measure what the diff can change, as the Levels section of the `qwik-test-coverage` skill says:

- **Run `main` and the PR by turns,** several times. Ignore a difference smaller than between two runs of `main`.
- **Grow the input,** such as rows or routes. Time must not grow faster.
- **`pnpm test.bench` can pass on a slowdown of up to 3x:** compare each `factor` that it prints.
- **Report what gets worse too,** such as FCP when clicks get faster.

### 4. Tests And Docs

Go through the Review section of the `qwik-test-coverage` skill, and run each cell that has no test. Then:

- **The goal must explain** each existing test or snapshot that changes.
- **JSDoc, docs and changeset** follow the `qwik-pull-request` skill. Run their code samples.
- **Without the fix, each new test must fail,** for the expected reason:

  ```bash
  git diff origin/main...HEAD -- <source files> | git apply -R &&
    # when the test reads the build, rebuild here, and again after the restore
    pnpm vitest run <test file> # or its suite's command, from the `qwik-e2e` skill
  git restore <source files>
  ```

### 5. Report

Try to prove each finding wrong, and drop those that don't hold. Give the others the priority that their issue
would have, from `.github/priority-labels.md`. A `P1` or a `P2` blocks the merge.

```md
X is the right fix, because of Y. I ran Z, but not Z'.

## Findings

1. **`P2` When A, `API` / logic X does Y.** On `main`, it does Z. `file.ts:12` // most urgent first, each with its steps or failing test, and a fix

## Already on `main` // not what the PR claims to fix

1. `API` / logic X' does Y'. `file.ts:34`

## Tests to add

[test trees]
```
