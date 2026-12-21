# Glossary

The word to write for each Qwik and web concept, general words in one file and the rest in one file
per Qwik package, in sections by mechanism:

- [general.md](general.md): people, UX, DX and AX, and release words, for every package.
- [router.md](router.md): Qwik Router, with the browser words its tests use.
- [core.md](core.md): Qwik core, with the preloading and testing words its tests use.
- [optimizer.md](optimizer.md): the Rust and TypeScript optimizers, with the Vite, Rolldown and build
  words their tests use.
- [qwikify.md](qwikify.md): Qwik React, with the React words its tests use.
- [cli.md](cli.md): `create-qwik` and the `qwik` CLI, with the starter and migration words their
  tests use.
- [utils.md](utils.md): `@qwik.dev/utils`, the less common helpers.

## Where It Applies

Test names, plans, PR descriptions, issues, changesets, new error messages and the docs.

The docs describe what users write and see, so they use these words for public APIs and behavior
only. They never use internal names or APIs: underscore-prefixed exports, `q:` attributes, wire
files and requests such as `q-route.json`, or runtime internals such as vnodes and cursors.

## Looking A Word Up

Before you write, read the file of the package you work on. Always read `general.md` with it, and
`core.md` too when you read `router.md`. Each entry is one bullet, `- term: ✅ words to write ❌ words
to avoid`, nested under the term it belongs to. Nouns come first and verbs last on both sides.

For a single word, search every file. A word to avoid sits under ❌ of the entry to write instead:

```bash
grep -rin "waterfall" .agents/glossary
```

## Choosing Words

When no entry covers a concept, choose its word by these rules, then add the entry:

- **Precise over general.** Use the exact Qwik or web term: `routeLoader$`, not "data"; the
  `q-route.json` request, not "the request"; an MPA navigation, not "loads the page from the
  server"; a history entry, not "a page in history"; a 403 status code, not "an error"; a
  modulepreload, not "a link".
- **The source's own words.** Qwik's exports, as written (`useLocation()`, `<Link>`), and the web
  platform's words, as MDN and the HTML and HTTP specs use them (HTML document, history entry,
  status code, `beforeunload`).
- **The reader's words.** What the user sees for e2e tests (the browser's Back button, a label in
  quotes); API names for developer tests.
- **One concept, one word.** When a word has several meanings, write the precise one instead, and
  add the vague one to ❌.

The Glossary section of the `qwik-maintenance` skill says when and how to change these files.
