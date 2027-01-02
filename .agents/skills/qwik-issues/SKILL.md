---
name: qwik-issues
description: Use when opening, updating or commenting on a QwikDev/qwik issue, including the issue a maintainer's P1 to P3 PR starts from, a follow-up, a tracker, or a bug report drafted for an outside contributor.
---

# Qwik Issues

Load the `qwik-prose` skill now.

Issues are public. Before you open or comment on one about the team's internal work (CI, releases, tooling,
process) or something sensitive, ask the user, and act only on their yes.

## Security Problems

A security problem never goes in a public issue, comment or PR: it goes through a private security
advisory, as `SECURITY.md` says.

## Reuse First

Open a new issue only when none covers the problem:

```bash
gh issue list --repo QwikDev/qwik --search "<keywords>"
gh issue view <n> --comments
```

When one does, compare it and its comments with the sections of Writing An Issue. Post one comment with only
those that are missing, unclear or outdated:

```md
## Current state (update)

When A, `API` / logic X does Y instead of Z.
```

If it has no reproduction and you can't reproduce the problem, tell the user: they decide whether to ask the
reporter again or close the issue.

## Writing An Issue

Read [issue.md](../qwik-prose/references/issue.md) in full now.

Open the issue with `gh issue create`. Its sections are `##` headings. When a plan exists, copy them from
its Issue and Solutions sections.

### Title

```md
// The problem, not the solution
`API` / logic X does Y instead of Z
```

### Problem space

See [Problem space](../qwik-prose/references/issue.md#problem-space).

### Current state

See [Current state](../qwik-prose/references/issue.md#current-state).

### Reproduction

See [Reproduction](../qwik-prose/references/issue.md#reproduction).

### Solutions

Always for `P1` and `P2`. For `P3`, only when more than one fix is plausible. See
[Solutions](../qwik-prose/references/issue.md#solutions).

## POCs

When you wrote POCs, post what they showed in one comment on the issue. Leave out what its Solutions already say:

```md
## POCs

I built A and B, and ran `command` on each.

**A looks more promising:** it fixes Z, and no click takes more round trips than on `main`.

- **Why not B:** because of Y, a click takes 2 round trips instead of 1.
- **What A doesn't fix:** `API` / logic X still does Y when Z. // or what the POCs didn't check
```

## Labels

Maintainers label the issue as the `qwik-triage` skill says, with the PR's priority when it comes with a PR.

## Outside Contributors

`gh issue create` can't fill in the bug form, so write its headings in the body, in this order:

```md
// Title
[🐞] `API` / logic X does Y instead of Z

### Area

### Versions

// The next three as Problem space, Current state and Reproduction in issue.md

### Problem

### Current and expected behavior

### Reproduction

### Priority you'd give it

### Will you open a PR?

### Environment
```

## Trackers

A tracker is a parent issue that lists the cases of one problem. Maintainers keep it by hand. Open one, or
change what it lists, only when the user asks.

```md
// Title
Tracking(X): the problem Y, in plain words

// What it lists, and the rule that decides whether an issue belongs
Issues where X does Y. An issue belongs here when Z.

From most to least important:

// Each line starts with the issue's `v2 GA`, `P1` or `P2` label, when it has one

1. [v2 GA] [P1] #1234
2. [P2] #2345
3. #3456
```

- **Its labels:** `tracker`, its areas, the priority of its most urgent open issue, and `v2 GA` when an open
  issue on it has that label. Keep them, and the labels on each line, in step with the issues.
- **A long list** may be split into groups under bold names, each numbered from 1.
- **Each listed issue** is also a sub-issue, unless it already has a parent, and its description starts with
  a line of its own: `tracked in #<tracker>`.
- **When an issue you open or triage fits the rule,** propose its line and rank to the user, and add it on
  their yes. When in doubt, leave it out. A problem with no issue gets one first.
- **When an issue closes,** keep its line.
- **When an issue doesn't belong,** delete its line without renumbering, and its `tracked in` line. Then
  note where it went: `#1234 moved to #2345: X`.
