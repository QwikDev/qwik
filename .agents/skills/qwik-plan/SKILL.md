---
name: qwik-plan
description: Plan a change for my review. Use when I ask for a plan, in a sentence or with /qwik-plan.
---

# Qwik Plan

Load the `qwik-prose` skill now.

- **Draft in one file** from step 1, `.claude/drafts/<topic>.md` in this session's folder. Each time it
  changes, link it in the chat, and send it when your tools can send files. In the chat, only write what
  changed and your questions.
- **Never commit** the draft, `.claude/poc/` or `.claude/other-libs/`.
- **Don't edit project files** until I approve the plan, apart from POCs.
- **In a forked session,** start a fresh plan.

## Steps

1. **Pin down the issue.** Read enough code to explain it, draft Issue, Related Issues, Goal and Out of
   Scope, then ask me your questions (AskUserQuestion). Don't research solutions until I confirm these
   sections.
2. **Research.** Read how the code works today, then ask me as Research below says.
3. **Offer a comparative analysis** when the design holds several separate choices, or one that needs
   careful trade-offs. On my yes, read
   [references/comparative-analysis.md](references/comparative-analysis.md) in full and follow it.
4. **Find the tests.** Load the `qwik-test-coverage` skill and follow its steps in the draft, but stop
   before Test Bodies. Ask me about the behaviors to confirm now, since my answer can rule out a solution.
5. **Write the plan.** Finish it in the draft file, then ask me to approve it. Don't use plan mode.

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

Write these sections in this order. Several of them use
[points-to-review.md](../qwik-prose/references/points-to-review.md): read it in full now.

### Issue

Read [issue.md](../qwik-prose/references/issue.md) in full now.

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

### 🤔 Behavior to confirm

See [Behavior to confirm](../qwik-prose/references/points-to-review.md#behavior-to-confirm).

### Solutions

A comparative analysis takes this section's place. For the ⚠️ risks, see
[Risks](../qwik-prose/references/points-to-review.md#risks).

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

Approving the plan approves its commits and tests. Split the work into as many commits as can each be
reviewed, and pass the tests, on their own. Order them as the Commits section of `AGENTS.md` says.

```md
1. `refactor: move X out of Y`: `file.ts`. // no change in behavior
2. `fix: X does Y' instead of Y`: `file.ts`.
3. `feat: add X`: `file.ts`, `other-file.ts`.

[test trees] // with a comparative analysis, each test of a use case starts with its ID: D1.2
```

### Out of Scope

See [Out of Scope](../qwik-prose/references/points-to-review.md#out-of-scope).
