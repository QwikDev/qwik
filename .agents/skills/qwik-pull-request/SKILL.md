---
name: qwik-pull-request
description: Use when opening or updating a QwikDev/qwik pull request, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Fill the repo's PR template (`.github/PULL_REQUEST_TEMPLATE.md`), starting with its Summary.
Rewrite the whole description, Summary included, each time the PR changes; never append to it.

## Issue First

A maintainer's `P1`, `P2` or `P3` PR starts from an issue that holds the why: reuse the one that
covers the problem, or open one, following the `qwik-issues` skill. A `P4` PR (docs, chores, typos)
doesn't need one. A security problem never goes in a public PR description either: it goes through
a private security advisory, as `SECURITY.md` says.

Link the issue from the PR with `fixes #1234`. Link related issues with a plain reference
(`related to #1234`): a closing keyword would close them on merge. A PR from a branch of this repo
that fixes a `P1` or `P2` issue takes over that issue's card on the project board.

## Summary

Three sentences, in this order:

1. The issue: `Fixes #1234:` and, in a few words, what goes wrong or is missing. A `P4` PR with no
   issue says what's wrong in plain words.
2. The fix: what the PR changes, in plain words.
3. The impact and risks: who notices the change, and what could break.

Add a small table or code snippet only when it shows the change better than words: a performance
change, or the code users or agents write before and after (DX/AX). Numbers come only from
measurements made for this PR, with the command under the table; without one, leave the table out.

An example, with made-up numbers:

```md
# Summary

A click whose handler imports a lazy chunk waits for a second round trip before the handler runs.
The preloader now fetches that chunk together with the handler.
Such clicks respond one round trip sooner; pages preload a few more kilobytes up front.

| Click to handler run, Slow 4G | before | after  |
| ----------------------------- | ------ | ------ |
| lazy chunk in handler         | 820 ms | 410 ms |

Measured with `pnpm playwright test e2e/preloader-e2e --config e2e/preloader-e2e/playwright.config.ts`.
```

## Description

Every PR gets, under Description:

- a minimal code example of the change when it applies, and always for optimizer PRs: the smallest
  input, and the output or behavior before and after;
- a **Risks** paragraph, only for big risks of the chosen solution that the issue's Solutions and
  risks section doesn't already cover, in two or three plain sentences, never a list; leave it out
  when none is left;
- a `## Behavior to confirm` section, just above the tests, when a test may expect the wrong
  behavior: the ones the plan left open and the ones you found since, as the `qwik-test-coverage`
  skill describes them; leave it out when none is left, and don't repeat them under Risks;
- the tests that cover it, as a tree per test file with the marks of the `qwik-test-coverage`
  skill, folded as described under Test Trees.

The problem space, the current state and the solutions weighed live in the issue, not in the PR.

## Test Trees

On GitHub, a test tree folds like code in an editor: each test file and `describe` block opens and
closes, and a bar marks each level's indent. Write the trees with their code fences into a file, then
turn them into that HTML:

```bash
node .agents/skills/qwik-pull-request/scripts/test-tree.mjs trees.md
```

Paste what it prints under Description, with a blank line before and after it. Don't write the HTML
by hand.

GitHub caps a description, and each comment, at 65,536 characters. When the description would pass
60,000, post the trees as the PR's first comment instead, and link that comment from the
Description. Each time the description changes, edit that comment rather than posting a new one.
Split trees that pass 60,000 characters on their own across several comments, by test file.

## Assignee And Priority

Maintainers (`gh api repos/QwikDev/qwik --jq .permissions.push` prints `true`) open their PRs with
`--assignee @me` and label each PR following the `qwik-triage` skill, with exactly one priority from
the PR lines of `.github/priority-labels.md`. Each time they update the description, they check the label, and add
themselves as assignee (`gh pr edit --add-assignee @me`) if nobody is assigned. Other contributors
skip both steps.

## Outside Contributors

When the user has no write access and the change would be `P1` or `P2` by the PR lines of
`.github/priority-labels.md`, warn them before starting the work: the team will likely close or
redo the PR. Offer to draft an issue instead, following the `qwik-issues` skill, and open the PR only if the
user still wants it.
