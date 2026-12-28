---
name: qwik-pull-request
description: Use when opening or updating a QwikDev/qwik pull request, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Read `.agents/shared-sections.md` in full now: the description uses its sections.

## Before You Open It

### Issue First

A maintainer's `P1`, `P2` or `P3` PR starts from an issue that holds the why: reuse the one that
covers the problem, or open one, following the `qwik-issues` skill. A `P4` PR doesn't need one. When
the change fixes a security problem, stop and follow the Security Problems section of the
`qwik-issues` skill.

When the PR fixes a case that the issue doesn't show, add its snippet to the issue.

### Outside Contributors

When the user is an outside contributor and the change would be `P1` or `P2` by the PR lines of
`.github/priority-labels.md`, warn them before starting the work: the team will likely close or redo
the PR. Offer to draft an issue instead, following the `qwik-issues` skill, and open the PR only if
the user still wants it.

## Description

Fill the repo's PR template (`.github/PULL_REQUEST_TEMPLATE.md`) with these sections, in this order.
Rewrite the whole description each time the PR changes; never append to it.

```md
## Fixes

## Summary

## Changes

## 🤔 Behavior to confirm

## ⚠️ Risks

## Tests

## Out of Scope
```

### Fixes

List every issue the PR fixes, one per line, as `- fix #1234`. Always write `fix`, and repeat it on
each line: GitHub closes only the issues that have the keyword right before their number. Link
related issues with a plain reference (`related to #1234`): a closing keyword would close them on
merge.

### Summary

Three sentences, in this order:

1. The issue: in a few plain words, what goes wrong or is missing.
2. The fix: what the PR changes, in plain words.
3. The impact: who notices the change, and how.

Numbers come only from measurements made for this PR. Pick the ones the team already follows, and
give each its own line, with its current value and the PR's:
`**Core size:** <current> -> <PR's> bytes`. Add the command that gives it, unless a test in the repo
already checks it.

An example, with made-up numbers:

```md
## Summary

A click whose handler imports a lazy chunk waits for a second round trip before the handler runs.
The preloader now fetches that chunk together with the handler.
Such clicks respond one round trip sooner; pages preload a few more kilobytes up front.

**Click to handler run, Slow 4G:** 820 ms -> 410 ms
(`pnpm playwright test e2e/preloader-e2e --config e2e/preloader-e2e/playwright.config.ts`)

**Core size:** 32,100 -> 32,150 bytes
```

### Changes

Leave it out when the Summary says it all. Otherwise, a nested list:

- Group the changes by what they do: fixes and features first, then refactors, then the rest.
- One line per change: what differs for the end-user or the developer, or, for a refactor, what is
  simpler.
- When the commits are easier to review one by one, say so.

### Test Trees

On GitHub, a test tree folds like code in an editor: each test file and `describe` block opens and
closes, and a bar marks each level's indent. Write the trees with their code fences into a file, then
turn them into that HTML:

```bash
node .agents/skills/qwik-pull-request/scripts/test-tree.mjs trees.md
```

Paste what it prints under Tests, with a blank line before and after it. Don't write the HTML by
hand.

GitHub caps a description, and each comment, at 65,536 characters. When the description would pass
60,000, post the trees as the PR's first comment instead, and link that comment from Tests. Each time
the description changes, edit that comment rather than posting a new one. Split trees that pass
60,000 characters on their own across several comments, by test file.

## Assignee And Priority

Maintainers open their PRs with `--assignee @me` and label each PR following the `qwik-triage` skill.
Each time they update the description, they check the label, and add themselves as assignee
(`gh pr edit --add-assignee @me`) if nobody is assigned. Outside contributors skip both steps.
