---
name: qwik-pull-request
description: Use when opening or updating a QwikDev/qwik pull request, writing or rewriting its description, or deciding its assignee and priority label.
---

# Qwik Pull Request

Fill the repo's PR template (`.github/PULL_REQUEST_TEMPLATE.md`), starting with its Summary.
Rewrite the whole description, Summary included, each time the PR changes; never append to it.

## Summary

Three sentences, in this order:

1. The issue: what goes wrong or is missing, for the user or the developer.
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

- a minimal code example of the change when it applies: the smallest input, and the output or
  behavior before and after;
- the tests that cover it, as a tree per test file in the format of the Plan section of the
  `qwik-plan` skill.

PRs labeled `P1` or `P2` also get the plan's sections, in the plan's order, with the Plan's steps
saying what the PR changed. When a GitHub issue covers the problem, link it (`fixes #1234`) in
place of the Issue section, and keep a two-line summary of the current state and its repro so
reviewers don't need to open the issue; still write the Problem space when the issue doesn't lay it
out clearly.

Link every issue the PR fixes with `fixes #1234`. Link related issues with a plain reference
(`related to #1234`): a closing keyword would close them on merge. A PR from a branch of this repo
that fixes a `P1` or `P2` issue takes over that issue's card on the project board.

## Assignee And Priority

Maintainers (`gh api repos/QwikDev/qwik --jq .permissions.push` prints `true`) open their PRs with
`--assignee @me` and give each PR exactly one priority label from the PR lines of
`.github/priority-labels.md`. Each time they update the description, they check the label, and add
themselves as assignee (`gh pr edit --add-assignee @me`) if nobody is assigned. Other contributors
skip both steps.

## Outside Contributors

When the user has no write access and the change would be `P1` or `P2` by the PR lines of
`.github/priority-labels.md`, warn them before opening the PR: the team will likely close or redo
it.
Offer to draft an issue instead, titled `[🐞] …`. `gh issue create` can't fill in the bug form, so
write the body with the form's headings, in this order:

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
the problem, in full, the steps to see it there, and your priority guess. Inline code isn't enough.
Open the PR only if the user still wants it.

## Issues

Don't file an issue for the problem the PR fixes. Offer to file one, using the repo's issue
template, for a related issue or follow-up the PR leaves out when users are likely to hit it, or
when the design needs discussion before code.
