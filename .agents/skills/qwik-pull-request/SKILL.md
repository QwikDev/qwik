---
name: qwik-pull-request
description: Use when opening or updating a QwikDev/qwik pull request, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Fill the repo's PR template (`.github/PULL_REQUEST_TEMPLATE.md`), starting with its Summary.
Rewrite the whole description, Summary included, each time the PR changes; never append to it.

## Issue First

A maintainer's `P1`, `P2` or `P3` PR starts from an issue that holds the why; a `P4` PR (docs,
chores, typos) doesn't need one. Issues are public, so ask the user first, and act only on their
yes, before opening or commenting on one for work that is internal to the team (CI, releases,
tooling, team process) or sensitive. A security problem never goes in a public issue, comment or PR
description: it goes through a private security advisory, as `SECURITY.md` says.

Before opening the PR:

1. Look for an issue that already covers the problem
   (`gh issue list --repo QwikDev/qwik --search "<keywords>"`, then `gh issue view <n> --comments`).
   Open a new one only when none does.
2. With no such issue, open one with `gh issue create`, titled plainly, with these headings:
   - `### Problem space`: the general problem, outside this codebase.
   - `### Current state`: how the code handles it today and where it fails. For a bug, a minimal
     reproduction: a repository or `qwik.new` link, or the failing test the PR adds when it shows
     the bug on its own.
   - `### Solutions and risks`: the approaches worth weighing. Group solutions that share their
     risks under one `####` subsection; a solution with a different approach and different risks
     gets its own. In each subsection, name each solution in a line, then summarize its important
     risks in two or three plain sentences, never a list: weigh every risk you can think of, and
     keep only the ones a reviewer must know. Always for `P1` and `P2`; for `P3`, only when more
     than one fix is plausible.

   A plan made with the `qwik-plan` skill already holds these: its Issue section fills the first two
   headings, and its Solutions and risks section, rewritten in the form above, fills the third.
3. With an existing issue, read it and its comments against the same headings. For each heading
   that is missing, unclear or outdated there, post one comment with only those sections, each
   titled `### <Heading> (update)`, such as `### Current state (update)`. Don't repeat what the
   issue already says well. If it has no reproduction and you can't reproduce the problem, tell the
   user: they decide whether to ask the reporter again or close the issue.
4. Give the issue the labels it's missing, the PR's priority and its type and area labels, so triage
   leaves it alone. Don't change a priority it already has.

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
- the tests that cover it, as a tree per test file in the format of the Plan section of the
  `qwik-plan` skill.

The problem space, the current state and the solutions weighed live in the issue, not in the PR.

## Assignee And Priority

Maintainers (`gh api repos/QwikDev/qwik --jq .permissions.push` prints `true`) open their PRs with
`--assignee @me` and give each PR exactly one priority label from the PR lines of
`.github/priority-labels.md`. Each time they update the description, they check the label, and add
themselves as assignee (`gh pr edit --add-assignee @me`) if nobody is assigned. Other contributors
skip both steps.

## Outside Contributors

When the user has no write access and the change would be `P1` or `P2` by the PR lines of
`.github/priority-labels.md`, warn them before opening the PR: the team will likely close or redo
it. Offer to draft an issue instead, titled `[🐞] …`. `gh issue create` can't fill in the bug form,
so write the body with the form's headings, in this order:

```md
### Area
### Versions
### Problem
### Current and expected behavior
### Minimal reproduction
### Steps to reproduce
### Priority you'd give it
### Will you open a PR?
### Environment
```

Under them go the problem space, the current state, a link to a runnable minimal reproduction (a
repository the user publishes, or a `qwik.new` playground) holding only the code needed to reproduce
the problem, in full, the steps to see it, and your priority guess. Without a link, put the full code
and steps under "Steps to reproduce". Open the PR only if the user still wants it. A security
problem goes through the private advisory form in `SECURITY.md` instead, never a public issue.

## Other Issues

Offer to file an issue, with the Issue First headings, for a related problem or follow-up the PR
leaves out when users are likely to hit it, or when the design needs discussion before code.
