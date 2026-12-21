---
name: qwik-glossary
description: Use when adding, changing or removing words in .agents/glossary/, when a review corrects a word in a test name, plan, PR or issue, or when two words compete for one Qwik or web concept.
---

# Qwik Glossary

`.agents/glossary/` picks the word to write for each Qwik concept, one file per area of Qwik
(`router.md`, …). Test names, plans, PR descriptions and issues use it; the `qwik-test-coverage`
skill points to it.

## When To Update

- **A review corrects a word** in a test name, plan, PR or issue: put the right word under Say and
  the corrected one under Avoid, in its entry or a new one.
- **A public API is added, renamed or removed:** add, rename or remove its entry.
- **Two words compete for one concept** in names or docs: ask the maintainer which one to keep, and
  list the other under Avoid.
- **An area has no file yet:** add `<area>.md` and list it in `README.md`.

## Choosing Words

- **Precise over general.** Use the exact Qwik or web term: `routeLoader$`, not "data"; the
  `q-route.json` request, not "the request"; an MPA navigation, not "loads the page from the
  server"; a history entry, not "a page in history"; a 403 response, not "an error"; a
  modulepreload, not "a link".
- **The source's own words.** Qwik's exports, as written (`useLocation()`, `<Link>`), and the web
  platform's words, as MDN and the HTML and HTTP specs use them (HTML document, history entry,
  response status, `beforeunload`).
- **The reader's words.** What the user sees for e2e tests (the browser's Back button, a label in
  quotes); API names for developer tests (`AGENTS.md`, Naming).
- **One concept, one word.** When a word has several meanings, write the precise one instead, and
  list the vague one under Avoid.

## Entries

```md
### <term, as it appears in a name>

<One or two sentences: what it is.>

- Say: <the forms to use>.
- Avoid: <words people used for the same thing>.
- Example: `<a test title that uses it>`
```

- Write API names as Qwik exports them, with their `$` and brackets.
- List under Avoid only words someone used. They work as an index: an agent that thinks "route
  check" finds the entry that says `q-route.json`.
- Use lists, not tables: Prettier pads every table cell to the widest one in its column, so one long
  cell rewrites every row.
- Check every API name against the exports or the `*.api.md` reports on main before adding it.

## Keeping Tools In Step

- A word that is wrong in every test title also goes in
  `eslint-rules/test-conventions/title-words.mjs`, with a case in its unit test.
- The docs glossary (`packages/docs/src/components/glossary/glossary.data.ts`) teaches what things
  are. When it uses another word, keep this glossary's word in names, and fix the docs when a change
  touches that page.

## Verification

```bash
pnpm prettier --check --ignore-path /dev/null .agents
pnpm vitest run eslint-rules
```
