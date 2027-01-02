---
name: qwik-skills-maintenance
description: Use when editing Qwik's AI agent guidance (AGENTS.md, CLAUDE.md, .agents/skills, .agents/glossary), adding or changing rules, skills or glossary words, when the user or a review corrects a word in a test name, plan, PR or issue, keeping AI guidance from going stale, or updating assistant setup docs.
---

# Qwik Skills Maintenance

- **Prefer a test to a template, and a template to a rule.** Tests go in `.agents/guidance.unit.ts`,
  `scripts/workflows.unit.ts` and `eslint-rules/`.
- **When the user corrects a text,** fix the template or the rule that let it through, in the same turn.
- **Write each rule once,** in the skill and the section it's about, and never repeat `AGENTS.md` in a
  skill. Make it general: what only fits one PR belongs in that PR's code and tests.
- **Before you finish,** keep only the lines that change what an agent does, then run
  `pnpm vitest run .agents eslint-rules scripts`.

## Where It Goes

- **`AGENTS.md`:** what every task needs. `CLAUDE.md` only imports it.
- **A skill:** what one kind of task needs. Keep it in `SKILL.md`, even when it's long, unless several skills
  share it.
- **The Review section of a package's skill:** what to check when a diff touches that package.
  `qwik-code-review` only has what every package shares.
- **`references/` of `qwik-prose`:** a template that several skills use. Each skill links to the section it
  needs.
- **`.agents/glossary/`:** which word to write.
- **`CONTRIBUTING.md`:** the steps people follow to report an issue, open a PR and set up the repo. It links
  to the rules, and never repeats them.

## A Skill

In a template, X, Y and Z come in reading order, after A, B or C for a case. A second item uses X', Y'
and Z'.

````md
---
name: qwik-x
description: Use when doing X, Y or Z.
---

# Qwik X

// Rules for the whole skill

- **Rule X:** do Y.

## Section X

// Only what the template doesn't show
Do X because of Y.

// Loading a skill doesn't load the files it names
When A, read `references/x.md` in full now.

```md
`API` / logic X does Y because of Z. // only what this line doesn't show
```
````

## Glossary

Put the right word under ✅ and the corrected one under ❌, in every entry they fit. Then fix the word
everywhere else in the current work. When two words compete, ask the user which one to keep.

```md
// One concept per entry, in its package's file, or in `general.md` when every package uses it

- X: ✅ X; synonym of X; does Y ❌ wrong word for X; does Z // nouns, then verbs in the third person
  - `API` Y: ✅ `API` Y ❌ Y // belongs to X
```

Choose the word of a new entry by these rules:

- **Precise over general.** Use the exact Qwik or web term: `routeLoader$`, not "data"; the `q-route.json`
  request, not "the request"; a 403 status code, not "an error"; a modulepreload, not "a link".
- **The source's own words.** Qwik's exports as written (`useLocation()`, `<Link>`), and the web platform's
  words as MDN and the HTML and HTTP specs use them (HTML document, history entry, `beforeunload`).

Then place it:

- **A word that could mean several entries** goes under ❌ of each one: "navigation" could be an SPA
  navigation or an MPA navigation, so write which. If both SPA and MPA apply, say it explicitly.
- **Another entry's own term** never goes under ❌, unless both name one mechanism at two levels, such as
  `.cacheControl()` and `Cache-Control`.
- **A word that is wrong in every test title** also goes in
  `eslint-rules/test-conventions/title-words.mjs`.
