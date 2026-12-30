---
name: qwik-flaky-tests
description: Use when a test in the Qwik repo passes on a retry, fails only sometimes, only in CI or only on one OS or browser, or fails on a change that can't have caused it, to tell a flaky test from a bug and fix it in a PR of its own.
---

# Qwik Flaky Tests

When you find a flaky test, fix it right away, without asking, in a PR of its own. Then go back to your task.

## 1. Flaky, Or Your Change?

Run the test many times, on your branch and on `main`:

| Your branch     | `main`          | So                                                                      |
| --------------- | --------------- | ----------------------------------------------------------------------- |
| fails each time | passes          | Your change broke it: fix your change                                   |
| fails each time | fails each time | `main` is broken: tell the user                                         |
| fails sometimes | passes          | Your change adds a race: fix it in your PR                              |
| fails sometimes | fails sometimes | It's flaky: go on                                                       |
| passes          | passes          | Read the failure's trace, then run it as CI does, on its OS and browser |

```bash
# e2e: as CI does, without `slowMo` and retries
CI=1 GITHUB_ACTIONS=true pnpm playwright test <file> -g "<title>" --config e2e/<suite>/playwright.config.ts <browser> --retries=0 --repeat-each=100

# unit and spec; the CLI suite has its own command, in the `qwik-e2e` skill
pnpm vitest run <file> -t "<title>" --repeats=100

# when it only fails beside other tests
pnpm vitest run <folder> --sequence.shuffle
```

- **No failure yet?** Slow the machine down, with more `--workers` than it has cores.
- **CI's traces** are in the `playwright-report-…` artifacts of the failed run:
  `gh run download <run-id> --repo QwikDev/qwik`.
- **Write down the failure rate** and its command: the fix has to beat it.

## 2. A PR Of Its Own

First look for an open PR or issue that names the test. When there is none, start a branch from `main` in its own
worktree, so that your task's changes stay out of it:
`git fetch origin main && git branch <branch> origin/main && pnpm worktree add <branch>`.

## 3. The Cause

Name the two things whose order changes between a pass and a failure. Holding one of them back must make the test
fail each time. When it does, you found the cause:

| Cause                                                        | Fix                                                                           |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| The click comes before the qwikloader listens                | `await waitForQwikloader(page)`                                               |
| A layout shift moves the button during the click             | Wait for what causes the shift                                                |
| The check passes on an earlier state, such as the URL alone  | Wait for what only the final state shows                                      |
| The test acts during a wait, and the wait ends first         | Hold the request with `holdRequest()`                                         |
| The check is on a duration                                   | Count requests, calls or the work itself. For a timer, use fake timers        |
| One timeout covers a list of cases that grows                | One test per case, or a timeout per case                                      |
| Tests share a port, a file, a global or a cache              | Give each test its own, and clean it up                                       |
| The result depends on the OS, such as its paths or line ends | Compare what is the same on every OS                                          |
| Qwik itself does two things in the wrong order               | It's a bug that end-users can hit: fix Qwik, with a test that fails each time |

Before you blame the test, rule out the last row: would an end-user who acts at that moment see the problem?

Never make it pass with a retry, a fixed delay, `test.skip`, a weaker check, or a longer timeout when nothing
shows that the work needs that long.

When you can't find the cause, don't open a PR on a guess. Tell the user the failure rate, the trace and what you
ruled out.

## 4. The Proof

- **It no longer fails:** run the first command again. For a test that failed 1 time in N, run it at least 3 × N
  times.
- **It still catches the bug it's for:** break the code it covers, and check that it fails.

Then open the PR with the `qwik-pull-request` skill. Its Summary has the failures before and after, with the
command. In your task's PR, only write that the failure is unrelated, with a link to this PR.
