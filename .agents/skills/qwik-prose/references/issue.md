# Issue

The sections that explain a problem, in an issue and in a plan.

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

Always for a bug, and always code snippets, then steps: never a link to a playground or a repository.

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
