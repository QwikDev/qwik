---
name: qwik-prose
description: Use before writing or editing any text that people read about Qwik, such as an issue, a PR description, a plan, a review, a comment, a changeset, an error message or a docs page.
---

# Qwik Prose

- **Words** come from `.agents/glossary/`: read its `README.md` now. For the rest, short everyday
  words, no figures of speech, and "the server sends", not "is sent".
- **Before you post,** do a quick review to remove non-critical, irrelevant lines or parts of a sentence
  that add unnecessary noise and fatigue for the reader.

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
