---
name: qwik-issues
description: Use when opening, updating or commenting on a QwikDev/qwik issue, including the issue a maintainer's P1 to P3 PR starts from, a follow-up, a tracker, or a bug report drafted for an outside contributor.
---

# Qwik Issues

Issues are public. Ask the user first, and act only on their yes, before opening or commenting on
one for work that is internal to the team (CI, releases, tooling, team process) or sensitive. A
security problem never goes in a public issue or comment: it goes through a private security
advisory, as `SECURITY.md` says.

## Reuse First

Look for an issue that already covers the problem
(`gh issue list --repo QwikDev/qwik --search "<keywords>"`, then `gh issue view <n> --comments`).
Open a new one only when none does.

With an existing issue, read it and its comments against the headings below. For each heading that
is missing, unclear or outdated there, post one comment with only those sections, each titled
`### <Heading> (update)`, such as `### Current state (update)`. Don't repeat what the issue already
says well. If it has no reproduction and you can't reproduce the problem, tell the user: they decide
whether to ask the reporter again or close the issue.

## Writing An Issue

Open it with `gh issue create`, titled plainly, with these headings:

- `### Problem space`: the general problem, outside this codebase.
- `### Current state`: how the code handles it today and where it fails. For a bug, a minimal
  reproduction: a repository or `qwik.new` link, or the failing test a PR adds when it shows the bug
  on its own.
- `### Solutions and risks`: the approaches worth weighing. Group solutions that share their risks
  under one `####` subsection; a solution with a different approach and different risks gets its
  own. In each subsection, name each solution in a line, then summarize its important risks in two
  or three plain sentences, never a list: weigh every risk you can think of, and keep only the ones
  a reviewer must know. Always for `P1` and `P2`; for `P3`, only when more than one fix is
  plausible.

A plan made with the `qwik-plan` skill already holds these: its Issue section fills the first two
headings, and its Solutions and risks section, rewritten in the form above, fills the third.

## Labels

Maintainers (`gh api repos/QwikDev/qwik --jq .permissions.push` prints `true`) label the issue
following the `qwik-triage` skill, with the PR's priority when it comes with a PR. Other contributors
can't label issues.

## Outside Contributors

`gh issue create` can't fill in the bug form, so when the user has no write access, write the body
with the form's headings, in this order, and title it `[🐞] …`:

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
and steps under "Steps to reproduce".

## Follow-Ups

Offer to file an issue for a related problem or follow-up that the current work leaves out when users
are likely to hit it, or when the design needs discussion before code.

## Trackers

A tracker is a parent issue, labelled `tracker`, that lists the issues that are cases of one
problem, most important first. Maintainers keep trackers by hand: nothing adds to one automatically.

Open one, or change what it lists, only when the user asks.

- Title: `Tracking(<what>): <the problem, in plain words>`, such as `Tracking(preloader): …`.
- Labels: `tracker`, its areas, the priority of its most urgent open issue, and `v2 GA` when an open
  issue on it carries that label.
- First paragraph: what it lists, and the rule that decides whether an issue belongs.
- Then `From most to least important:` and a numbered list, one issue per line: `1. #<n>`. GitHub
  shows its title and state. Before the reference, write the issue's `v2 GA`, `P1` or `P2` label
  when it has one: `1. [v2 GA] [P1] #<n>`.
- A long list may be split into groups under bold names, each numbered from 1.
- Add each issue as a sub-issue too, unless it already has a parent.
- Start each listed issue's description with a line of its own: `tracked in #<tracker>`.

An issue goes on a tracker only when it fits that rule. When in doubt, leave it out. A problem with
no issue gets one first.

When an issue you open or triage fits, propose its line and rank to the user, and add it on their
yes. Keep a closed issue's line, and keep the labels on its line and on the tracker in step with the
issues'. Delete the line of one that doesn't belong, without renumbering, with its `tracked in`
line, and note where it went: `#<n> moved to #<m>: <why>`.
