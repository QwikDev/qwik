---
name: qwik-triage
description: Use when a QwikDev/qwik maintainer's agent labels an issue or pull request, including one it opens, to pick its type, areas, version and priority. Its rules sections also feed the triage workflow.
---

# Qwik Triage

For maintainers only: outside contributors can't label issues or PRs.

Label an issue or PR with the rules below when you open it, update it, or are asked to triage it:

- Add only the labels it's missing (`gh issue edit <n> --add-label …`, or `gh pr edit`). Never change
  a priority it already has, except on the user's own PR when its scope changed: then tell them.
- Always give it a priority. The triage workflow skips every issue and PR that has one, so a priority
  keeps it from adding labels of its own. Its automatic runs also skip issues that maintainers open;
  runs started by hand from the Actions tab don't.
- Judge the priority from what you can check: read the code involved, run the reproduction, and look
  for related issues and PRs.
- Then check whether an issue belongs on a tracker, as the Trackers section of the `qwik-issues` skill
  says.

The triage workflow (`.github/workflows/triage.yml`) labels the issues and PRs from forks that have
no priority. It sends the matching rules section below, with `.github/priority-labels.md`, to a model
with no tools. It also asks the reporter of a new bug for a missing reproduction, and removes
`needs reproduction` once they add one, unless a maintainer added the label. `scripts/triage.ts` finds
the sections by their headings, so keep both headings and keep each section self-contained.

## Issue Rules

- Type, exactly one: `bug`, `enhancement` or `docs`.
- Areas, only when clearly relevant: `runtime`, `optimizer`, `router`, `SSR`, `preloader`,
  `reactivity`, `styling`, `types`, `starters`, `Insights`, `DX`, `performance`, `migration`. The
  bug form's "Area" answer is a hint.
- `V1`, when the issue is about Qwik v1 (`@builder.io/qwik` or `@builder.io/qwik-city`). Qwik v2
  issues get no version label.
- Priority, exactly one, from the issue lines of `.github/priority-labels.md`. Give `P1` very
  sparingly. Judge it from the problem and the reproduction alone: the bug form's "Priority you'd
  give it" answer is the reporter's guess, so don't let it sway you either way.
- Needs reproduction: a bug with neither code snippets and the steps to follow, nor a link to a
  runnable minimal reproduction, such as a repository, StackBlitz or `qwik.new` link. The label only
  asks for one: an issue that describes the problem clearly stays open and gets triaged like any
  other.

## PR Rules

- Priority, exactly one, from the PR lines of `.github/priority-labels.md`. Judge it from the changed
  files, the size, the changeset bumps and what the description says the PR changes. A priority the
  author suggests doesn't count.
- Areas, only when clearly relevant, from the same list as issues.
