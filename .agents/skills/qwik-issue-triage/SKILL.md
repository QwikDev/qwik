---
name: qwik-issue-triage
description: Use when triaging QwikDev/qwik issues, labeling them, giving them a priority, or asking for a reproduction. Triage runs periodically on a maintainer's machine through scripts/issue-triage.ts.
---

# Qwik Issue Triage

Triage runs through `scripts/issue-triage.ts`, not through an agent session with tools. Issue text
is written by anyone, so the script gives the model no tools, no MCP servers and no skills: the
model only returns labels as JSON, and the script checks them against the lists in Rules before
applying them.

## Run It

```bash
GH_TOKEN=<token> node scripts/issue-triage.ts --dry-run
```

- Use a fine-grained token limited to Issues read and write on QwikDev/qwik, not your own `gh`
  login, so an issue that fools the model can at worst pick wrong labels.
- `--dry-run` prints what it would do; drop it to apply. `--limit <n>` triages only the first `n`
  issues.
- It picks every open issue without a priority label, adds only the labels an issue is missing, and
  never removes one.
- It posts the reproduction request only on bugs opened in the last 14 days that link no repository,
  StackBlitz or `qwik.new` reproduction.
- It prints one line per issue: the labels added, and whether it asked for a reproduction.

To run it on a schedule, call the same command from cron, launchd or the desktop app's scheduled
tasks. Never give an agent session the issue text with tools turned on.

## Rules

The script sends this section and Priority Labels in `CONTRIBUTING.md` to the model as its rules.

- Type, exactly one: `bug`, `enhancement` or `docs`.
- Areas, only when clearly relevant: `runtime`, `optimizer`, `router`, `SSR`, `preloader`,
  `reactivity`, `styling`, `types`, `starters`, `Insights`, `DX`, `performance`, `migration`. The
  bug form's "Area" answer is a hint.
- Version, when the issue says it: `V1` or `V2`; otherwise `unknown`.
- Priority, exactly one, from the issue lines of Priority Labels. Give `P1` very sparingly. Judge it
  from the problem and the reproduction alone: the bug form's "Priority you'd give it" answer is the
  reporter's guess, so don't let it sway you either way.
- Needs reproduction: a bug without a link to a runnable minimal reproduction, such as a repository,
  StackBlitz or `qwik.new` link. Inline code isn't enough.
