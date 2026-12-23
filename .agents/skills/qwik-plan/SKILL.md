---
name: qwik-plan
description: Plan a change for my review. Use when I ask for a plan, in a sentence or with /qwik-plan.
---

# Qwik Plan

Draft in one file from step 1, `.claude/drafts/<topic>.md` in this session's folder, and update that
file as we go. Each time you change it, link it in the chat, and send it when your tools can send
files, so I can always open it from there. In the chat, only write what changed and your questions,
never the draft itself.

Never commit the draft, the plan, `.claude/poc/` or `.claude/other-libs/`. Apart from POCs, don't
edit project files until I approve the plan.

A forked session starts a fresh plan.

## Steps

1. **Pin down the issue.** Read enough code to explain it, draft the Issue, Related issues and Goal
   sections in the file, then ask me your questions (AskUserQuestion). Don't research solutions
   until I confirm the sections.
2. **Research.** Read how the code works today. When it's worth it, ask me in one short question
   (AskUserQuestion) which of these to run, naming each library and POC and the folder it will go
   in, with no method, cost or caveats, and start them only on my yes:
   - **Other libraries**, when the general problem is likely solved elsewhere: one subagent per
     library (`researcher` when defined), each in its own `.claude/other-libs/<name>/` folder in
     this session's folder.
   - **POCs**, when a specific solution needs checking in this repo: one subagent per POC
     (`researcher` when defined), each in its own `.claude/poc/<name>/` folder in this session's
     folder.

   Start all of them at once, in parallel.

3. **Offer a comparative analysis when it's worth it.** When the design holds several separate
   choices, or a choice needs careful trade-offs, offer a comparative analysis laid out as in
   [references/comparative-analysis.md](references/comparative-analysis.md). Start it only on my
   yes.
4. **Find the tests.** Load the `qwik-test-coverage` skill and follow its steps 1 to 7 in the draft.
   They give the test trees of the Plan section, and the results to list in Behavior to confirm. Ask
   me about those now, since my answer can rule out a solution.
5. **Write the plan.** Enter plan mode, write the whole plan to its plan file, which the plan pane
   shows and which replaces the draft, then call ExitPlanMode for my review. In tools without plan
   mode, finish the plan in the draft file.

On feedback, edit the plan in place and list what changed at the top. Write in plain English and the
project's words.

## Sections

1. **Issue**: the problem from the user's or the developer's side, explained from scratch, in two
   sub-sections:
   - **Problem space**: the general problem, outside this codebase.
   - **Current state**: how the code handles it today and where it fails. A minimal repro code
     example if applicable.
2. **Related issues**: other problems that touch this one, each with a line on how, when there are
   any. When one should be fixed first, ask me; on my yes, start a session to fix it in its own
   worktree: a fork when it needs this conversation (it gets its own worktree only when this session
   runs in one), otherwise a fresh session with `use_worktree: true`.
3. **Goal**: one or two sentences on what's true once we're done. Then **Non-goals**: what this work
   leaves out on purpose.
4. **Behavior to confirm**: each result you're unsure is right for the end-user or the developer,
   numbered 1, 2, 3, as the `qwik-test-coverage` skill describes it. Leave it out when you have no
   doubt.
5. **Solutions and risks**: the approaches worth weighing, lettered A, B, C. Under each, its risks
   numbered A1, A2: the bugs it could bring, and what makes it harder to maintain than today's code.
   When no test can catch a risk, say so and name the code to review. When a solution only works with
   one answer to a behavior to confirm, give its number, and don't explain it again. With a
   comparative analysis, the analysis takes this section's place.
6. **Target design**: the chosen solution and why. When several real use cases matter, give each a
   short subsection with a code example, comparing the choice with the others.
7. **Plan**: the steps, with every test of the target design, as the trees from step 4. Each risk of
   the chosen solution gets at least one test, tagged with its ID. So does another solution's risk
   that could hit the chosen one too, or that a later change could bring back. With a comparative
   analysis, each use case the chosen options pass that a test can check, tagged with its ID (D1.2).
   Approving the plan approves these tests.
8. **Follow-ups**: small, clear TODOs found along the way that this work doesn't need.
9. **Further exploration**: questions not clear enough to plan yet; they need research first.

To tell a behavior to confirm from a risk, suppose the code does exactly what the plan says. If the
result could still be wrong for the end-user or the developer, I settle it: it's a behavior to
confirm. If only a mistake in the code could make it wrong, now or in a later change, a test settles
it: it's a risk. Write each one in its own section only.

Test tree example, with B chosen and one behavior to confirm:

```
src/queue.unit.ts
describe('runAll')
  ✓ runs every task
  ~ stops when the queue is empty (moved from the top level)
  + WHEN a task queues another while running THEN it runs both (B2)
  describe('GIVEN the tasks [ok, throws, ok]')
    ~ ⚠️(1) waits for tasks -> THEN it runs the third task
    + THEN it counts 2 run and 1 failed (B1)
    + THEN it returns the second task's error (A1)
```
