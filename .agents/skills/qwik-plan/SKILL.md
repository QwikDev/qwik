---
name: qwik-plan
description: Plan a change for my review. Use when I ask for a plan, in a sentence or with /qwik-plan.
---

# Qwik Plan

Load the `qwik-prose` skill now.

- **Draft in one file** from step 1, `.claude/drafts/<topic>.md` in this session's folder. Each time it
  changes, link it in the chat, and send it when your tools can send files. In the chat, only write what
  changed and your questions.
- **Never commit** the draft, the plan, `.claude/poc/` or `.claude/other-libs/`.
- **Don't edit project files** until I approve the plan, apart from POCs.
- **On feedback,** edit the plan in place and list what changed at the top.
- **In a forked session,** start a fresh plan.

## Steps

1. **Pin down the issue.** Read enough code to explain it, draft Issue, Related Issues and Goal, then ask
   me your questions (AskUserQuestion). Don't research solutions until I confirm these sections.
2. **Research.** Read how the code works today, then ask me as Research below says.
3. **Offer a comparative analysis** when the design holds several separate choices, or one that needs
   careful trade-offs. On my yes, read
   [references/comparative-analysis.md](references/comparative-analysis.md) in full and follow it.
4. **Find the tests.** Load the `qwik-test-coverage` skill and follow its steps in the draft, but stop
   before Test Bodies. Ask me about the behaviors to confirm now, since my answer can rule out a solution.
5. **Write the plan.** Enter plan mode, write the whole plan to its plan file, which replaces the draft,
   then call ExitPlanMode. In tools without plan mode, finish the plan in the draft file.

## Research

Study a library when the general problem is likely solved elsewhere. Write a POC when a solution needs
checking in this repo. On my yes, start them all at once, one subagent each (`researcher` when defined),
in this session's folder.

```md
// One question (AskUserQuestion), with no method, cost or caveats
Which of these should I run?

- **Library X**, in `.claude/other-libs/x/`
- **POC Y**, in `.claude/poc/y/`
```

## The Plan

Write these sections in this order. 🤔 Behavior to confirm goes before Solutions, and Out of Scope before
Further Exploration.

### Issue

Problem space and Current state, as in the Writing An Issue section of the `qwik-issues` skill.

### Related Issues

When one should be fixed first, ask me. On my yes, start a session to fix it in its own worktree: a fork
when it needs this conversation and this session runs in a worktree, otherwise a fresh session with
`use_worktree: true`.

```md
- #1234: X also does Y, because of Z. // how it touches this issue
```

### Goal

```md
When A, end-users/developers can do X.
```

### Solutions

A comparative analysis takes this section's place.

```md
- **A. Make X do Y.** It fixes Z.
- **B. Make X' do Y'.** It fixes Z', but only if X does Y in 🤔1. // needs one answer to a behavior to confirm
  - ⚠️ **Case A:** It happens when X, because of Y.
```

### Target Design

````md
**A. Make X do Y**, because of Z.

#### Use case X // only when several real ones matter

```tsx
const withA = codeSnippet;
const withB = codeSnippet;
```
````

### Plan

Approving the plan approves its tests.

```md
1. Do X in `file.ts`.
2. Do Y in `file.ts`.

[test trees] // with a comparative analysis, each test of a use case starts with its ID: D1.2
```

### Further Exploration

```md
- Does X do Y when Z? // needs research before we can plan it
```
