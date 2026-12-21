---
name: qwik-glossary
description: Use when adding, changing or removing words in .agents/glossary/, when a review corrects a word in a test name, plan, PR or issue, or when two words compete for one Qwik or web concept.
---

# Qwik Glossary

`.agents/glossary/` picks the word to write for each concept, one file per Qwik package
(`router.md`, …), in `##` sections by mechanism. Test names, plans, PR descriptions and issues use it; the `qwik-test-coverage` skill
points to it.

## When To Update

- **A review corrects a word** in a test name, plan, PR or issue: add the right word to ✅ and the
  corrected one to ❌, in its entry or a new one.
- **A public API is added, renamed or removed:** add, rename or remove its entry.
- **Two words compete for one concept** in names or docs: ask the maintainer which one to keep, and
  add the other to ❌.
- **A package has no file yet:** add `<package>.md` and list it in `README.md`.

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

Entries that share a mechanism go under one `##` section, such as Browser, SPA or Server / RPC. Each
entry is one bullet: the term, then ✅ and ❌ on the same line. A term that belongs to another nests
under it, such as a prop under its component and a value under its prop; a smaller group nests under
a plain label with no ✅ or ❌, such as history:

```md
## SPA

- SPA navigation: ✅ SPA navigation ❌ client-side navigation; navigation
  - `<Link>`: ✅ `<Link>` ❌ link; Link
    - `<Link>` prefetch: ✅ `<Link>` prefetch; `prefetchData`; `prefetchBundles` ❌ prefetch; preload
      - `intent`: ✅ `intent` ❌ on hover; hover prefetch
```

- ✅ lists the words to write, starting with the entry's own term, then any common synonym that is
  just as precise (route loader and loader for `routeLoader$`); ❌ the words people used instead.
  Keep both to the words themselves: no examples or definitions.
- Every entry has a ❌; an entry with nothing to avoid doesn't belong.
- ❌ never lists the term of an unrelated entry: `full page reload` has its own, so it stays out of
  MPA navigation's ❌. Two entries for one mechanism at different levels may list each other, so a
  test picks the level it checks: hovering and `pointerenter`, `.cacheControl()` and
  `Cache-Control`.
- Broad words go under ❌ of each precise entry they stand in for: navigation under SPA and MPA
  navigation, request under `q-route.json` and the `q-loader` request, loader under blocking and
  streamed `routeLoader$`.
- One term per entry: `<Link>` and `<a>`, or `routeAction$` and `<Form>`, get an entry each.
- Apply a correction to every entry it fits, not only the one where it came up.
- Put an entry in the file of the Qwik package whose tests use it. Browser and web platform words
  go in a Browser section of that file, as `router.md` does for navigation.
- Write API names as Qwik exports them, with their `$` and brackets, and check each one against the
  exports or the `*.api.md` reports on main before adding it.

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
