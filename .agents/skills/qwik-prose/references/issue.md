<!-- Used by qwik-issues, qwik-plan -->

# Issue

## Problem space

```md
// What they want to do, with nothing about how Qwik works
End-users/developers do X to get Y. They expect Z.
```

## Current state

A short description, with no code.

```md
When A, `API` / logic X does Y instead of Z.
```

## Reproduction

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
  [Run in your own app](../../../../CONTRIBUTING.md#run-in-your-own-app) says.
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

## Solutions

For what counts as ⚠️, see [Risks](points-to-review.md#risks).

```md
- **A. Make X do Y.** It fixes Z.
- **B. Make X' do Y'.** It fixes Z', but only if X does Y in 🤔1. // only in a plan: it needs one answer to a behavior to confirm
  - ⚠️ **Case A:** It happens when X, because of Y.
```
