---
name: qwik-prose
description: Use before writing or editing any text that people read about Qwik, such as an issue, a PR description, a plan, a review, a comment, a changeset, an error message or a docs page.
---

# Qwik Prose

- **Style:** short everyday words, no figures of speech, and "the server sends", not "is sent".
- **Before you post,** do a quick review to remove non-critical, irrelevant lines or parts of a sentence
  that add unnecessary noise and fatigue for the reader.

## Words

Read `.agents/glossary/general.md` now, with the file of each package you write about:

- `.agents/glossary/core.md`: Qwik core, with preloading and testing.
- `.agents/glossary/router.md`: Qwik Router and the browser. Read `core.md` with it.
- `.agents/glossary/optimizer.md`: both optimizers, Vite, Rolldown and builds.
- `.agents/glossary/qwikify.md`: Qwik React.
- `.agents/glossary/cli.md`: `create-qwik` and the `qwik` CLI, with starters and migration.
- `.agents/glossary/utils.md`: `@qwik.dev/utils`.

```md
- term: ✅ words to write ❌ words to avoid
```

To find what to write instead of a word, look for it under ❌:

```bash
grep -rin "jank" .agents/glossary
```

When no entry covers a concept, add one as the Glossary section of the `qwik-skills-maintenance` skill
says.

### No Hydration Terminology

The Resumability and Preloading sections of `.agents/glossary/core.md` list the words to write, and
the hydration words each one replaces.

The word "hydration" may appear only when explicitly contrasting Qwik with hydration-based
frameworks, and the sentence must make clear that hydration is what other frameworks do and what
Qwik avoids. For example: "Unlike frameworks that hydrate on the client, Qwik resumes from
serialized state."

React islands in `@qwik.dev/react` are the one exception: React, not Qwik, hydrates them, so "React
hydrates the island" is right.

## A Review Comment

````md
// One sentence on the problem, then one on the fix
`API` / logic X is problematic because of Y. Could it do Z instead?

```ts
// general comment
const minimalReproduction = codeSnippet; // inline comment
```
````

## Shared sections

### Issue

#### Problem space

```md
// What they want to do, with nothing about how Qwik works
End-users/developers do X to get Y. They expect Z.
```

#### Current state

A short description, with no code.

```md
When A, `API` / logic X does Y instead of Z.
```

#### Reproduction

Always for a bug. First reproduce it in a fresh v2 app, outside this repo. Without `@rc`, you get v1:

```bash
pnpm create qwik@rc empty ../my-repro
```

Then write it in one of these forms, with the steps to follow, and never as a link to a playground:

- **Code snippets,** when pasting them into that app shows the problem.
- **A link to that app's repository,** when it also needs other dependencies, configuration, assets or an
  adapter, or too many files to paste. Still show the code that matters in the issue. The repository is
  public and on the user's account, so don't create it yourself: give them this command.

```bash
cd ../my-repro && git init && git add . && git commit -m "repro" && gh repo create my-repro --public --source . --push
```

In both forms:

- **Link the app to this repo** only to check a fix, or whether `main` still has the problem, as
  [Run in your own app](../../../CONTRIBUTING.md#run-in-your-own-app) says.
- **Before you post,** follow the steps exactly as written, and tell the user if you couldn't.
- **Public APIs only,** as an app would use them.
- **The fewest files and packages:** a core problem fits in one file that imports only `@qwik.dev/core`, and
  runs in the v2 playground. Add an `entry.server.tsx` that imports `@qwik.dev/core/server` only when the
  problem depends on a render option, and routes only when nothing but the Router shows the problem, even if
  its cause is in core.
- **Several cases:** give each one a heading with its own version, code and steps, unless they share the
  same code.
- **Nothing to see on the page:** log the problem to the console.
- **Optimizer problem:** the smallest input, the output it gives today, and the one it should give.

````md
Core `2.0.0` // or Core + Router, ESLint, Optimizer, with the version you ran it on

Full app: https://github.com/user/my-repro // only when pasting the code isn't enough

// The whole file. With several files, write its path above each one

```tsx
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  return <button onClick$={() => minimalReproduction()}>Label</button>;
});
```

1. Click "Label".

It shows Y instead of Z.
````

### Points to review

A point that the user settles stays, with their reason instead of yours.

👀 marks a point that the user confirmed, or said is out of scope. Before you remove one, tell the user.

#### 🤔 Behavior to confirm

```md
1. **Case A:** `API` / logic X does Y because of Z. // the user hasn't answered yet
2. 👀 **Case B:** `API` / logic X' does Y' because of Z'. // the user confirmed it
```

#### ⚠️ Risks

A risk is a security, performance or maintenance problem that is both severe and hard to test. Most
changes have none.

```md
1. **Case A:** It happens when X, because of Y. Check `file.ts`.
```

#### Out of Scope

```md
// The problem only: no reason, no next step

1. `API` / logic X still does Y when Z.
2. 👀 `API` / logic X' still does Y' when Z': #1234. // only a PR that fixes exactly this
```
