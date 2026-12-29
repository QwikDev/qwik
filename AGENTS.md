# Qwik v2 agents reference, instructions and rules

> Canonical source for repo-wide AI coding agent rules. For contributor setup, see
> [CONTRIBUTING.md](./CONTRIBUTING.md). For package-specific workflows, load the relevant
> `.agents/skills/*/SKILL.md` file. To change any of them, load the `qwik-skills-maintenance` skill.

## Project Snapshot

Qwik is a resumable web framework. SSR serializes application and framework state into HTML, and
the client resumes without re-running component code. Qwik v2 is a rewrite with VNode-based
runtime work, rewritten reactive primitives, a new serialization mechanism, and package names under
`@qwik.dev/*`.

Key concepts: resumability, QRLs, `$`-suffixed optimizer boundaries, fine-grained signals, VNodes,
the cursor system, and the Rust optimizer.

## Monorepo Map

- Base branch and release branch for v2 PRs: `main`. V1 lives on the `v1` branch.

| Package                  | Path                          | Notes                                                                  |
| ------------------------ | ----------------------------- | ---------------------------------------------------------------------- |
| `@qwik.dev/core`         | `packages/qwik`               | Core runtime, SSR, optimizer-facing code                               |
| `@qwik.dev/router`       | `packages/qwik-router`        | Routing, middleware, adapters, SSG                                     |
| `@qwik.dev/react`        | `packages/qwik-react`         | React integration                                                      |
| `@qwik.dev/utils`        | `packages/qwik-utils`         | Less-common helpers (`usePoll`, `zod$`), may use qwik internals        |
| `@qwik.dev/dom`          | `packages/qwik-dom`           | Server-side DOM implementation                                         |
| `@qwik.dev/qwik-vite`    | `packages/qwik-vite`          | `vite-plugin-qwik`, private, bundled into `@qwik.dev/core/optimizer`   |
| `@qwik.dev/ts-optimizer` | `packages/ts-optimizer`       | TypeScript optimizer, private, bundled into `@qwik.dev/core/optimizer` |
| `@qwik.dev/optimizer`    | `packages/optimizer`          | Rust optimizer, WASM, NAPI bindings; kept for parity comparison        |
| `eslint-plugin-qwik`     | `packages/eslint-plugin-qwik` | ESLint rules                                                           |
| `create-qwik`            | `packages/create-qwik`        | Project scaffolding CLI                                                |
| `qwik-docs`              | `packages/docs`               | Docs site, private package                                             |
| `insights`               | `packages/insights`           | Analytics dashboard, private package                                   |

Use v2 package names (`@qwik.dev/core`, `@qwik.dev/router`, etc.). Do not introduce v1
`@builder.io/qwik` or `@builder.io/qwik-city` imports except when working on explicit
compatibility override code.

## Setup And Iteration Loop

This is the canonical loop for nearly all framework work. Default to it; do not substitute broader
commands:

### Getting started

```bash
pnpm i
```

```bash
pnpm build.core # for a fresh start
pnpm build.full # for a fresh start and you are working on the docs or the other packages
pnpm build.rust # only when working on the Rust optimizer; the only step that needs the Rust toolchain
```

The local scripts and tests use the TypeScript optimizer (`tsOptimizer: true` in the repo's own
vite configs and test harnesses), so no Rust toolchain or prebuilt bindings are needed for them.
Keep that flag on any new repo-owned `qwikVite()` call site; the plugin still defaults to the Rust
optimizer for published apps. `QWIK_OPTIMIZER=rust` (or `ts`) overrides the flag for a whole run, which
is how CI runs the e2e suites on both optimizers; it needs `pnpm build.rust` or
`pnpm build.platform.copy` first.

### Iterating

```bash
# Fast dev build — required once before any tests can run, and again after framework
# source changes when the verification consumes build output (all e2e suites do)
pnpm build.core.dev

# Closest focused unit/spec test
pnpm vitest run packages/qwik/src/core/tests/use-task.spec.tsx

# Focused e2e test
pnpm playwright test e2e/qwik-e2e/tests/events.e2e.ts --browser=chromium --config e2e/qwik-e2e/playwright.config.ts
```

`build.core.dev` also re-emits fresh Qwik and Router `.d.ts` incrementally (via `tscDevDts` + re-export shims), so editing a public signature no longer leaves stale types — `build.watch` skips the type pass to stay instant.

### When making a PR

```bash
# for type-level verification when no focused test covers the change
pnpm tsc.check

# Lint and check formatting, as CI's Lint Package job does; it needs the built ESLint plugin
pnpm build.eslint
pnpm lint

# update the API reports; never edit an `*.api.md` file by hand
pnpm api.update

# Verify the build passes
pnpm build.core

# Verify unit tests pass
pnpm test.unit

# Verify the E2Es pass
pnpm test.e2e.chromium

# In case of html output change, update the ssg snapshot
pnpm test.e2e.router.ssg.update

# In case of a new feature, run the test.bench
pnpm test.bench

# In case of qwikloader changes
pnpm vitest packages/qwik/src/qwikloader.unit.ts -u
```

If any of those fail, fix and push your changes.

Open the PR and write its description with the `qwik-pull-request` skill.
After every push to an open PR, load that skill again and update the description, tests included.

## Rules

Recent Qwik v2 work by core maintainers favors small, behavior-shaped changes with regression proof.
Follow that bias:

### Guidance Freshness

- If a skill or reference you used is stale, incomplete, or contradicted by current source, update
  it before finishing the task unless the user explicitly restricted the scope.
- When a change adds, renames or removes a public API, or the user or a review corrects a word,
  update `.agents/glossary/` in the same turn, without being asked.
- For both, load the `qwik-skills-maintenance` skill: it says where a lesson goes and how to write it.

### Skill Selection

Load a skill before the first step its row covers, not after: before reading code to plan a
change, before the first edit, before writing or reviewing a test, and before drafting an issue, a
PR or its description. Small changes count: a one-line fix in `packages/qwik` still loads
`qwik-core`.

- When unsure whether a skill applies, load it. Reading a skill costs less than redoing work that
  missed its rules; if it turns out not to apply, set it aside.
- Load every skill that matches. A Router bug fix usually needs `qwik-router`,
  `qwik-test-coverage`, `qwik-e2e` when it adds an e2e test, and `qwik-pull-request`
  to open the PR.
- When a skill names a file in `.agents/` or another skill, open it and read it in full before you go
  on, once per session. If the skill says when to open it, wait for that moment. If it names one
  section, read that section.
- When the task moves into another row's area, such as from the code to its PR, load that skill
  then.

| Skill                     | Use when                                                                   |
| ------------------------- | -------------------------------------------------------------------------- |
| `qwik-core`               | Editing/reviewing `packages/qwik/**` core runtime code                     |
| `qwik-router`             | Editing/reviewing router runtime, buildtime, middleware, adapters, or SSG  |
| `qwik-optimizer`          | Editing/reviewing either optimizer, WASM, NAPI, or optimizer-facing output |
| `qwik-e2e`                | Creating, debugging, or running Playwright e2e suites                      |
| `qwik-docs`               | Writing/editing docs content, docs site routes, or docs LLM outputs        |
| `qwik-skills-maintenance` | Editing `AGENTS.md`, skills or the glossary, or stale guidance             |
| `qwik-prose`              | Writing any text that people read, from a PR to an error message           |
| `qwik-plan`               | Planning a change                                                          |
| `qwik-test-coverage`      | Planning, naming, grouping or reviewing tests, or picking their level      |
| `qwik-issues`             | Opening, updating or commenting on an issue or a tracker                   |
| `qwik-pull-request`       | Opening a PR, or writing or updating its description                       |
| `qwik-security-review`    | A change touches a trigger listed under Security And Supply Chain          |
| `qwik-triage`             | Labeling an issue or PR as a maintainer: type, areas, priority             |

If no skill fits, stay with these repo-wide rules and inspect local source before changing code.

If a skill above is not loadable (for example in a checkout without symlinks), read it directly at
`.agents/skills/<name>/SKILL.md`.

Keep the `qwik-` prefix on skill names. Agents list them beside user and plugin skills, so the
prefix keeps the list unambiguous.

### Glossary

`.agents/glossary/` picks the word to write for each Qwik and web concept. Before you write any text
that people read, from a test name to a changeset or an error message, load the `qwik-prose` skill: it
says which files to read.

### Changesets

When a change affects published packages, add a changeset under `.changeset/`, one per patch,
minor or major change, in one or two short sentences on the bug fix, feature or breaking change,
never the internals.

- Use `patch` for bug fixes: focus on the issue rather than the solution.
- `minor` for new features: explain the new feature.
- `major` for API removal: may also include a new feature, but it must remove or break a public API.
- Write the changeset summary in lowercase (e.g. `fix:`)

### Commits

- One coherent set of changes per commit. Do not fold an unrelated fix into a commit for another
  change.
- Fixes that are independent of the branch's main change, and refactors that prepare it, get their own
  commits, placed before it, so they can be reviewed and cherry-picked on their own.
- Write the subject as a short imperative summary. The body explains the "why" tersely when it is
  not obvious from the subject. The "what" and "how" live in the code; summarize them only when the
  commit is large.
- When a branch has grown out of that shape, rewrite it into that order before review instead of
  stacking fix-up commits.

### Code Quality

#### Sanity

- Avoid duplicates as much as possible, in code, tests, docs and skills alike. Write each thing once,
  where its subject lives, and have the other places use it or point to it.
- Each commit lists the code, tests and rules it repeats. Read that list before you push, so push in
  a separate command. Reuse what it names and amend the commit, or tell the user why both should
  stay.
- Do not leave debug logging or temporary names in the final diff.
- Only add comments for crucial information that is not self-explanatory. Keep your comments
  constrained to 1 short sentence (10-ish words) maximum. Focus on explaining the why/issue rather
  than implementation details.

#### Naming

- Keep existing public API names unless the task is intentionally changing the API.

#### Control Flow

- Prefer early returns and guard clauses to nesting, so the main path stays at the outer
  indentation level.

#### Modularity

- Extract a helper only when two or more places call it, or when its name tells the reader
  something the code does not. Code used once that reads clearly stays inline.
- To name a step used once, prefer a named `const` to a function.
- Keep helpers close to their first use unless they are shared across files.
- Keep consumer- or framework-specific carve-outs (magic values, special cases) at the boundary that
  owns that knowledge; do not push them into a generic lower-level utility that should stay agnostic.

### Code Style

Prettier and ESLint define style. Test file suffixes:

| Pattern        | Usage                |
| -------------- | -------------------- |
| `*.unit.ts(x)` | Vitest unit files    |
| `*.spec.ts(x)` | Vitest spec files    |
| `*.e2e.ts`     | Playwright e2e files |

### Security And Supply Chain

Treat security-sensitive changes as behavior changes even when they look like config, dependency,
or CI maintenance. Load the `qwik-security-review` skill and pause for a focused security pass when
a change touches:

- authentication, authorization, sessions, cookies, redirects, URL parsing, filesystem paths, SSR,
  serialization, HTML/script output, request handling, or server adapters
- dependency versions, lockfiles, package manager settings, release scripts, publishing scripts, or
  build tooling
- GitHub Actions, reusable workflows, workflow permissions, tokens, secrets, cache keys, artifact
  upload/download, or deployment credentials

### Test Driven Development

Use test-driven development for behavior changes and bug fixes.

#### Required Workflow

1. Identify the observable behavior or invariant before editing implementation code.
2. Add or update the closest focused test that proves the behavior.
3. Run that test before the implementation change when feasible and confirm it fails for the
   expected reason.
4. Make the smallest implementation change that satisfies the test.
5. Rerun the focused test and keep iterating until it passes.
6. Run any broader verification required by the touched surface, such as API docs, optimizer
   snapshots, build output, or e2e coverage.

#### Test Selection

Pick, name, group and place tests with the `qwik-test-coverage` skill.

#### Exceptions

Docs-only, rules-only, formatting-only, dependency metadata, and generated-output maintenance
changes do not need a failing product test first. They still need the narrowest relevant
verification, such as formatting, generated-output checks, or docs build checks.

If dependencies, missing generated artifacts, or local environment constraints prevent a pre-fix
test run, write the focused test first, record the blocker, and run the test as soon as the blocker
is resolved.

### Outside Contributors

A maintainer has write access to QwikDev/qwik:
`gh api repos/QwikDev/qwik --jq .permissions.push` prints `true`. Everyone else is an outside
contributor: follow the Outside Contributors section of the `qwik-pull-request` skill before starting
a fix or feature for them.

### Boundaries

- Preserve user work and unrelated changes. Do not reset or revert unrelated files.
- Keep edits scoped to the package, generated-file boundary, and verification surface implied by the
  task.
- Do not commit `.only` tests.

### No Hydration Terminology

Qwik resumes; it never hydrates. Never use hydration words for Qwik, even casually. The No Hydration
Terminology section of the `qwik-docs` skill lists the few allowed mentions.
