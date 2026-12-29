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

## A Review Comment

````md
// One sentence on the problem, then one on the fix
`API` / logic X is problematic because of Y. Could it do Z instead?

```ts
// general comment
const minimalReproduction = codeSnippet; // inline comment
```
````

## 🤔 Behavior to confirm

A point that the user settles stays, with their reason instead of yours.

👀 marks a point that the user confirmed, or said is out of scope. Before you remove one, tell the user.

```md
1. **Case A:** `API` / logic X does Y because of Z. // the user hasn't answered yet
2. 👀 **Case B:** `API` / logic X' does Y' because of Z'. // the user confirmed it
```

## ⚠️ Risks

A risk is a security, performance or maintenance problem that is both severe and hard to test. Most
changes have none.

```md
1. **Case A:** It happens when X, because of Y. Check `file.ts`.
```

## Out of Scope

```md
// The problem only: no reason, no next step

1. `API` / logic X still does Y when Z.
2. 👀 `API` / logic X' still does Y' when Z': #1234. // only a PR that fixes exactly this
```
