---
name: qwik-triage
description: Use when triaging QwikDev/qwik issues or pull requests from forks, labeling them, giving them a priority, or asking for a reproduction. Triage runs periodically on a maintainer's machine through scripts/triage.ts and a read-only agent.
---

# Qwik Triage

Triage runs through `scripts/triage.ts`, for open issues and for PRs from forks that have no priority
label. Maintainers' agents label their own PRs through the `qwik-pull-request` skill. Issue and PR
text is written by anyone, so the agent that reads it runs in read-only mode and only returns labels
as JSON; the script checks them against its allowlists and is the only thing that writes to GitHub.

## Run It

Point `TRIAGE_AGENT` at your agent's command in read-only mode. Any agent works if it reads the
prompt on stdin, prints its JSON answer on stdout, and runs with no shell, file-writing or web
tools, no MCP servers and no skills. With Claude Code:

```bash
export TRIAGE_AGENT='claude -p --tools "" --strict-mcp-config --disable-slash-commands --model haiku'
GH_TOKEN=<token> node scripts/triage.ts --dry-run        # issues
GH_TOKEN=<token> node scripts/triage.ts --prs --dry-run  # PRs from forks
```

- Use a fine-grained token limited to Issues and Pull requests, read and write, on QwikDev/qwik, not
  your own `gh` login, so an issue or PR that fools the agent can at worst pick wrong labels. The
  script refuses to run without `GH_TOKEN`.
- `--dry-run` prints what it would do; drop it to apply. `--limit <n>` triages only the first `n`
  items.
- It adds only the labels an item is missing. The one label it removes is `needs reproduction`,
  once the issue's body or its author's comments link a reproduction; the agent plays no part in
  that.
- It sends the agent at most 20,000 characters of an issue or PR description, and never a PR's code:
  only its file list, size and changeset bumps.
- It posts the reproduction request only on bugs opened in the last 14 days that link no repository,
  StackBlitz or `qwik.new` reproduction. Links to QwikDev's own repositories don't count. It never
  comments on PRs.
- It prints one line per item: the labels added, and whether it asked for a reproduction.

To run it on a schedule, call the same commands from cron, launchd or your agent app's scheduled
tasks. Never give an agent issue or PR text with tools turned on.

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
