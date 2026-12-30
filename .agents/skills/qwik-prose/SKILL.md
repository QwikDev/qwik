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

## An Error Message

```md
// What failed and when, with the name or the value that caused it, then what the developer can do
Cannot do X when A: `nameX` is Y. Do Z instead.
```

## Shared Templates

Read the one you need in full, when you write its part:

- [issue.md](references/issue.md): Problem space, Current state, Reproduction and Solutions.
- [points-to-review.md](references/points-to-review.md): Behavior to confirm, Risks and Out of Scope.
