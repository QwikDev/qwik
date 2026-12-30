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

| Package                       | Path                                  | Notes                                                                  |
| ----------------------------- | ------------------------------------- | ---------------------------------------------------------------------- |
| `@qwik.dev/core`              | `packages/qwik`                       | Core runtime, SSR, optimizer-facing code                               |
| `@qwik.dev/router`            | `packages/qwik-router`                | Routing, middleware, adapters, SSG                                     |
| `@qwik.dev/react`             | `packages/qwik-react`                 | React integration                                                      |
| `@qwik.dev/utils`             | `packages/qwik-utils`                 | Less-common helpers (`usePoll`, `zod$`), may use qwik internals        |
| `@qwik.dev/dom`               | `packages/qwik-dom`                   | Server-side DOM implementation                                         |
| `@qwik.dev/qwik-vite`         | `packages/qwik-vite`                  | `vite-plugin-qwik`, private, bundled into `@qwik.dev/core/optimizer`   |
| `@qwik.dev/ts-optimizer`      | `packages/ts-optimizer`               | TypeScript optimizer, private, bundled into `@qwik.dev/core/optimizer` |
| `@qwik.dev/optimizer`         | `packages/optimizer`                  | Rust optimizer, WASM, NAPI bindings; kept for parity comparison        |
| `@qwik.dev/devtools`          | `packages/devtools`                   | Vite plugin that adds the DevTools to a dev server                     |
| `@devtools/browser-extension` | `packages/browser-extension`          | DevTools extension for Chrome and Firefox, private package             |
| `@qwik.dev/mcp`               | `packages/mcp`                        | MCP server that connects agents to a dev server                        |
| `eslint-plugin-qwik`          | `packages/eslint-plugin-qwik`         | ESLint rules                                                           |
| `create-qwik`                 | `packages/create-qwik`                | Project scaffolding CLI                                                |
| `qwik-docs`                   | `packages/docs`                       | Docs site, private package                                             |
| `insights`                    | `packages/insights`                   | Analytics dashboard, private package                                   |
| `supabase-auth-helpers-qwik`  | `packages/supabase-auth-helpers-qwik` | Supabase auth helpers, private package                                 |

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
optimizer for published apps.

### Iterating

Before you edit, find the part of the package that the change belongs to, and read its closest source and
tests. Then run the narrowest command that covers the change:

```bash
# Fast dev build — required once before any tests can run, and again after framework
# source changes when the verification consumes build output (all e2e suites do)
pnpm build.core.dev

# Closest focused unit/spec test
pnpm vitest run packages/qwik/src/core/tests/use-task.spec.tsx

# Focused e2e test
pnpm playwright test e2e/qwik-e2e/tests/events.e2e.ts --browser=chromium --config e2e/qwik-e2e/playwright.config.ts

# Open the test apps, or the docs site
pnpm serve
pnpm docs.dev
```

`build.core.dev` also re-emits fresh Qwik and Router `.d.ts` incrementally (via `tscDevDts` + re-export shims), so editing a public signature no longer leaves stale types — `build.watch` skips the type pass to stay instant.

### When making a PR

Load the `qwik-pull-request` skill before you open the PR: it lists the checks to run, and how to write the
changeset and the description. After every push to an open PR, load it again and update the description,
tests included.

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
| `qwik-plan`               | The user asks for a plan                                                   |
| `qwik-test-coverage`      | Planning, naming, grouping or reviewing tests, or picking their level      |
| `qwik-flaky-tests`        | A test passes on a retry, or fails on a change that can't have caused it   |
| `qwik-issues`             | Opening, updating or commenting on an issue or a tracker                   |
| `qwik-pull-request`       | Opening/updating a PR: checks, changeset, description, labels              |
| `qwik-code-review`        | Reviewing a PR or a branch, or measuring a change's performance            |
| `qwik-security-review`    | Touching auth, redirects, paths, SSR, serialization, dependencies or CI    |
| `qwik-triage`             | Labeling an issue or PR as a maintainer: type, areas, priority             |

If no skill fits, stay with these repo-wide rules and inspect local source before changing code.

If a skill above is not loadable (for example in a checkout without symlinks), read it directly at
`.agents/skills/<name>/SKILL.md`.

Keep the `qwik-` prefix on skill names. Agents list them beside user and plugin skills, so the
prefix keeps the list unambiguous.

### Commits

- One coherent set of changes per commit. Do not fold an unrelated fix into a commit for another
  change.
- Fixes that are independent of the branch's main change, and refactors that prepare it, get their own
  commits, placed before it, so they can be reviewed and cherry-picked on their own.
- Write the subject as `type(scope): description`, a short imperative summary such as
  `fix(qwik-router): keep the scroll position on Back`. The scope is optional.
- The body explains the "why" tersely when it is not obvious from the subject. The "what" and "how" live
  in the code; summarize them only when the commit is large.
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
- JSDoc on a public export has no such limit: see the Public API section of the `qwik-pull-request` skill.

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

Prettier and ESLint define style.

### Test Driven Development

Start a behavior change or a bug fix with a test that fails for the expected reason. Docs, rules,
formatting, dependency metadata and generated files only need the narrowest check.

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
Terminology section of the `qwik-prose` skill lists the few allowed mentions.
