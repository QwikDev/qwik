---
name: qwik-pull-request
description: Use when opening or updating a QwikDev/qwik pull request, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Load the `qwik-prose` skill now.

## Before You Open The PR

### Issue First

- **A maintainer's `P1`, `P2` or `P3` PR** starts from an issue that holds the why. Load the `qwik-issues`
  skill to reuse one or open one. When the PR fixes a case that the issue doesn't show, add its snippet to
  the issue.
- **A `P4` PR** doesn't need one.
- **When you find another problem along the way,** add it as a comment on the PR's issue. If it's
  unrelated, file an issue of its own.
- **A security problem:** stop and follow the Security Problems section of the `qwik-issues` skill.

### Outside Contributors

When their change would be `P1` or `P2` by the PR lines of `.github/priority-labels.md`, warn them before
starting the work, and open the PR only if they still want it:

```md
The team will likely close or redo this PR. Do you want me to draft an issue instead?
```

## Description

Fill `.github/PULL_REQUEST_TEMPLATE.md` with the templates of `qwik-prose` and the ones below, and keep the
order of the sections. Rewrite the whole description each time the PR changes; never append to it.

### Fixes

Repeat `fix` on each line: GitHub closes only the issues that have the keyword right before their
number. Leave out an issue that the PR only touches: it would close on merge.

```md
- fix #1234
- fix #2345
```

### Summary

One sentence each. Leave out the last two when there are none.

```md
When A, `API` / logic X does Y because of Z. // the issue
It now does Y' instead. // the solution
🤔 When B, it does X'. // the behaviors to confirm
⚠️ When C, it could do Z'. // the risks

**Core size:** X -> Y bytes
```

### Changes

Leave it out when the PR makes a single change, which the Summary already says. Otherwise, go through
the commits: each fix and feature that the reader would notice has its line, even when the Summary
names it.

```md
The commits are easier to review one by one.

// Fixes and features first, then refactors

- **`API` X**
  - **`option`** (new): does Y.
  - **Case A:** does Y instead of Z.
- **Logic X':** does Y' instead of Z'.
- **Refactors:** X does Y and Z in one place.
```

### Test Trees

Write the trees as the Tree section of the `qwik-test-coverage` skill says, with their code fences, into a
file. This turns them into HTML that folds on GitHub:

```bash
node .agents/skills/qwik-pull-request/scripts/test-tree.mjs trees.md
```

- **Paste what it prints** under Tests, with a blank line before and after it. Don't write the HTML by hand.
- **When the description would pass 60,000 characters,** post the trees as the PR's first comment, and link
  it from Tests. GitHub caps each one at 65,536. Later, edit that comment rather than posting a new one.
- **When the trees alone pass 60,000,** split them across several comments, by test file.

## Assignee And Priority

For maintainers only:

- **When you open the PR,** add `--assignee @me`, and label it as the `qwik-triage` skill says.
- **When you update the description,** check the label, and run `gh pr edit --add-assignee @me` if nobody is
  assigned.
