---
name: qwik-pull-request
description: Use when opening or updating a QwikDev/qwik pull request, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Fill the repo's PR template (`.github/PULL_REQUEST_TEMPLATE.md`), starting with its Summary.
Rewrite the whole description, Summary included, each time the PR changes; never append to it.

## Issue First

A maintainer's `P1`, `P2` or `P3` PR starts from an issue that holds the why: reuse the one that
covers the problem, or open one, following the `qwik-issues` skill. A `P4` PR doesn't need one. When
the change fixes a security problem, stop and follow the Security Problems section of the
`qwik-issues` skill.

Link the issue from the PR with `fixes #1234`. Link related issues with a plain reference
(`related to #1234`): a closing keyword would close them on merge.

## Summary

Three sentences, in this order:

1. The issue: `Fixes #1234:` and, in a few words, what goes wrong or is missing. A `P4` PR with no
   issue says what's wrong in plain words.
2. The fix: what the PR changes, in plain words.
3. The impact: who notices the change, and how.

Add a code snippet only when it shows the change better than words, such as the code users or agents
write before and after (DX/AX).

Numbers come only from measurements made for this PR. Pick the ones the team already follows, and
give each its own line, with its current value and the PR's:
`**Core size:** <current> -> <PR's> bytes`. Add the command that gives it, unless a test in the repo
already checks it.

An example, with made-up numbers:

```md
# Summary

A click whose handler imports a lazy chunk waits for a second round trip before the handler runs.
The preloader now fetches that chunk together with the handler.
Such clicks respond one round trip sooner; pages preload a few more kilobytes up front.

**Click to handler run, Slow 4G:** 820 ms -> 410 ms
(`pnpm playwright test e2e/preloader-e2e --config e2e/preloader-e2e/playwright.config.ts`)

**Core size:** 32,100 -> 32,150 bytes
```

## Description

Every PR gets, under Description:

- a minimal code example of the change when it applies, and always for optimizer PRs: the smallest
  input, and the output or behavior before and after;
- a `## ⚠️ Risks` section, as described under Risks; leave it out when the PR has none;
- the behaviors to confirm, as the Behavior to confirm section of the `qwik-test-coverage` skill
  says;
- the tests that cover it, as trees marked as the Marks section of the `qwik-test-coverage` skill
  says, and folded as described under Test Trees.

The problem space, the current state and the solutions weighed live in the issue, not in the PR.

## Risks

List the risks of the solution the PR ships. The other solutions and their risks stay in the issue.
Look for three kinds:

- **Bugs** it could bring.
- **Performance:** what it makes slower or heavier, even on purpose. Go through the Performance areas
  in `.agents/glossary/general.md`, and say who pays and when: a round trip on each click, more code
  on each page, CPU time on each request.
- **Maintenance:** what gets harder to change.

Then write the list:

- Number them, in three sentences at most each: what could go wrong, and for whom. Keep only the ones
  a reviewer must know.
- Put the risks that no test covers first, and name the code to review for each. Mark the tests that
  cover the others with `⚠️2`.
- Write them from the code as it is now, not from the issue or the plan, and drop a risk once the
  code rules it out.

```md
## ⚠️ Risks

1. **A slow task now holds up the others.** Tasks run one after the other, where they ran together
   before. No test covers it: review the loop in `src/queue.ts`.
2. **A task queued by another could never run.** The loop could end before it sees the new task.
```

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

Maintainers open their PRs with `--assignee @me` and label each PR following the `qwik-triage` skill.
Each time they update the description, they check the label, and add themselves as assignee
(`gh pr edit --add-assignee @me`) if nobody is assigned. Outside contributors skip both steps.

## Outside Contributors

When the user is an outside contributor and the change would be `P1` or `P2` by the PR lines of
`.github/priority-labels.md`, warn them before starting the work: the team will likely close or
redo the PR. Offer to draft an issue instead, following the `qwik-issues` skill, and open the PR only if the
user still wants it.
