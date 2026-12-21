---
name: qwik-glossary
description: Use when adding, changing or removing words in .agents/glossary/, when a review corrects a word in a test name, plan, PR or issue, or when two words compete for one Qwik or web concept.
---

# Qwik Glossary

`.agents/glossary/` picks the word to write for each Qwik concept, one file per area of Qwik
(`router.md`, …). Test names, plans, PR descriptions and issues use it; the `qwik-test-coverage`
skill points to it.

## When To Update

- **A review corrects a word** in a test name, plan, PR or issue: add the right word to ✅ and the
  corrected one to ❌, in its entry or a new one.
- **A public API is added, renamed or removed:** add, rename or remove its entry.
- **Two words compete for one concept** in names or docs: ask the maintainer which one to keep, and
  add the other to ❌.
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
  add the vague one to ❌.

## Entries

Each entry is a heading and two lines, nothing more:

```md
### route

✅ route; /product/
❌ page; destination
```

- ✅ lists the words to write, and a short example when the term needs one. ❌ lists only words
  someone used instead; an agent that thinks "route check" finds the entry for `q-route.json`.
- Write API names as Qwik exports them, with their `$` and brackets, and check each one against the
  exports or the `*.api.md` reports on main before adding it.
- Leave out definitions and test titles: the docs explain the concepts, and the glossary only picks
  words.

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
