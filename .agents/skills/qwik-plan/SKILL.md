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
   They give the test trees of the Plan section.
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
4. **Solutions and risks**: the approaches worth weighing, lettered A, B, C. Under each, its risks
   numbered A1, A2: how it could break things compared with today. With a comparative analysis, the
   analysis takes this section's place.
5. **Target design**: the chosen solution and why. When several real use cases matter, give each a
   short subsection with a code example, comparing the choice with the others.
6. **Plan**: the steps, with every test of the target design grouped in `describe` blocks, as a tree
   per test file in a code block: `✓` existing, `+` added, `~` changed, `-` removed. Existing tests
   keep their real names unless a rename reads clearer (mark it `~`); new tests come from step 4.
   Write a changed test as `~ previous name -> new name`, or `~ name` when only its body changes.
   When the `qwik-test-coverage` skill calls for restructuring old tests, do it in its own commit,
   before the change, without touching the test bodies, and write a moved test as
   `~ name (moved from <where it was>)`. Each risk of the chosen solution gets at least one test,
   tagged with its ID.
   So does another solution's risk that could hit the chosen one too, or that a later change could
   bring back. With a comparative analysis, each use case the chosen options pass that a test can
   check, tagged with its ID (D1.2). Approving the plan approves these tests.
7. **Follow-ups**: small, clear TODOs found along the way that this work doesn't need.
8. **Further exploration**: questions not clear enough to plan yet; they need research first.

Mark with ⚠️ any risk, use case or test that could let a bug through unless I review it closely:
you're unsure the design handles it, unsure the test would catch it, or a mistake would break
behavior users rely on. Put it right after the ID on risks and use cases (`B2⚠️`, `D1.2⚠️`), and
right after the `+`/`~`/`-` symbol on tests (`+⚠️`). Give a few words on why next to each marked
risk or use case, and next to a test only when the test itself is the doubt. List every marked item
in a **Review first** line under the plan's title. Keep them few: if everything is marked, nothing
is.

In a tree of tests for code that already exists, mark a test that fails with ❌ in the same place,
and end it with what happens today: `+❌ WHEN the user clicks the counter THEN it goes up (today, it
does not)`. That note only says what its own test shows: a failure that no test checks needs a test.
When several tests fail in the same cases of a loop only, say which cases once, at the end of the
`describe` line. Run a case to know that it fails, or tell the user that you only read the code.

Test tree example, with B chosen:

```
src/queue.unit.ts
describe('runAll')
  ✓ runs every task
  ~ stops when the queue is empty (moved from the top level)
  +⚠️ WHEN a task queues another while running THEN it runs both (B2)
  describe('GIVEN the tasks [ok, throws, ok]')
    ~ waits for tasks -> THEN it runs the third task
    + THEN it counts 2 run and 1 failed (B1)
    + THEN it returns the second task's error (A1)
```

Keep the trees in code blocks in the plan file. On GitHub, fold them as the `qwik-pull-request`
skill's Test Trees section says.
