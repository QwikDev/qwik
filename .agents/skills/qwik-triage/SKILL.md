---
name: qwik-triage
description: Use when triaging QwikDev/qwik issues or pull requests from forks, labeling them, giving them a priority, or asking for a reproduction. Triage runs in CI through the triage workflow and scripts/triage.ts.
---

# Qwik Triage

The triage workflow (`.github/workflows/triage.yml`) runs `scripts/triage.ts` for open issues and
for PRs from forks that have no priority label. Maintainers' agents label their own issues and PRs
through the `qwik-issues` and `qwik-pull-request` skills, so the workflow skips issues they open.
Issue and PR text is written by anyone, so the model that reads it gets no tools and only returns
labels as JSON; the script checks them against its allowlists and is the only thing that writes to
GitHub.

## How It Runs

- **New and edited issues:** on `issues` events, for that issue only.
- **Reproduction links:** when an issue's author comments, the script removes `needs reproduction`
  once the body or the author's comments link a reproduction. The model plays no part in that.
- **PRs from forks:** hourly. Their `pull_request` runs get no secrets.
- **By hand:** run the workflow from the Actions tab to triage everything without a priority, or one
  issue or PR by number. It defaults to a dry run, which prints what it would do.

It acts as the Qwik Triage GitHub App (Issues write, Pull requests read), with a token the workflow
mints for each run, so labels and comments come from `qwik-triage[bot]`. It needs the
`QWIK_TRIAGE_APP_CLIENT_ID` variable and the `QWIK_TRIAGE_APP_PRIVATE_KEY` and `QWIK_AGENT_TRIAGE_KEY`
secrets. Each run asks the Models API for the newest Sonnet that supports structured outputs, so a new Sonnet takes over on release; the API's default fallback model answers when Sonnet declines. A new Sonnet that rejects the request fails the runs, visible in Actions.

- It adds only the labels an item is missing, and never changes a priority it already has.
- It sends the model at most 20,000 characters of an issue or PR description, and never a PR's code:
  only its file list, size and changeset bumps.
- It posts the reproduction request only on bugs opened in the last 14 days that link no repository,
  StackBlitz or `qwik.new` reproduction. Links to QwikDev's own repositories don't count. It never
  comments on PRs.
- It prints one line per item, and the run fails when an item fails.

To run it locally, set `GH_TOKEN` to a fine-grained token limited to QwikDev/qwik (Issues write,
Pull requests read), never your own `gh` login, and `ANTHROPIC_API_KEY`, then
`node scripts/triage.ts [--prs] [--number <n>] [--dry-run] [--limit <n>]`.

## Issue Rules

The script sends this section and `.github/priority-labels.md` to the agent as its rules for issues.

- Type, exactly one: `bug`, `enhancement` or `docs`.
- Areas, only when clearly relevant: `runtime`, `optimizer`, `router`, `SSR`, `preloader`,
  `reactivity`, `styling`, `types`, `starters`, `Insights`, `DX`, `performance`, `migration`. The
  bug form's "Area" answer is a hint.
- Version, when the issue says it: `V1` or `V2`; otherwise `unknown`.
- Priority, exactly one, from the issue lines of `.github/priority-labels.md`. Give `P1` very
  sparingly. Judge it from the problem and the reproduction alone: the bug form's "Priority you'd
  give it" answer is the reporter's guess, so don't let it sway you either way.
- Needs reproduction: a bug without a link to a runnable minimal reproduction, such as a repository,
  StackBlitz or `qwik.new` link. The label only asks for one: an issue that describes the problem
  clearly stays open and gets triaged like any other.

## PR Rules

The script sends this section and `.github/priority-labels.md` to the agent as its rules for PRs
from forks.

- Priority, exactly one, from the PR lines of `.github/priority-labels.md`. Judge it from the changed
  files, the size, the changeset bumps and what the description says the PR changes. A priority the
  author suggests doesn't count.
- Areas, only when clearly relevant, from the same list as issues.
