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

Open the issue with `gh issue create`. Its sections are `##` headings. When a plan exists, copy them from
its Issue and Solutions sections.

### Title

```md
// The problem, not the solution
`API` / logic X does Y instead of Z
```

### Problem space

```md
// What they want to do, with nothing about how Qwik works
End-users/developers do X to get Y. They expect Z.
```

### Current state

A short description, with no code.

```md
When A, `API` / logic X does Y instead of Z.
```

### Reproduction

Always for a bug, and always code snippets, then steps: never a link to a playground or a repository.

- **Before you post,** follow the steps exactly as written, and tell the user if you couldn't.
- **Public APIs only,** as an app would use them.
- **The fewest files and packages:** a core problem fits in one file that imports only `@qwik.dev/core`, and
  runs in the v2 playground. Add routes only when nothing but the Router shows the problem, even if its cause
  is in core.
- **Several cases:** give each one a heading with its own Runs on line, code and steps, unless they
  share the same code.
- **Nothing to see on the page:** log the problem to the console.
- **Optimizer problem:** the smallest input, the output it gives today, and the one it should give.

````md
Runs on: core `2.0.0` // or core + Router, ESLint, optimizer, with the version you ran it on

// The whole file. With several files, write its path above each one

```tsx
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  return <button onClick$={() => minimalReproduction()}>Label</button>;
});
```

1. Click "Label".

It shows Y instead of Z.
````

### Solutions and risks

Always for `P1` and `P2`. For `P3`, only when more than one fix is plausible.

```md
- **A. Make X do Y.** It fixes Z.
- **B. Make X' do Y'.** ⚠️ It could break Z'. // only a risk as Risks defines it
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

### Problem

End-users/developers do X to get Y. They expect Z.

### Current and expected behavior

When A, `API` / logic X does Y instead of Z.

### Minimal reproduction

https://github.com/user/repository // or a `qwik.new` playground, with only the code that shows the problem

### Steps to reproduce

1. Do X.
2. It shows Y instead of Z.

// Without a link, the code goes here too, as Reproduction says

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
