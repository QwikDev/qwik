# Glossary

The words to use in test names, plans, PR descriptions and issues, one file per area of Qwik:

- [router.md](router.md): Qwik Router.

The docs glossary (`packages/docs/src/components/glossary/glossary.data.ts`) teaches what things
are; this one picks the word to write. When the two differ, use this one, and fix the docs when a
change touches them.

## Entries

```md
### <term, as it appears in a name>

<One or two sentences: what it is.>

- Say: <the forms to use>.
- Avoid: <words people used for the same thing>.
- Example: `<a test title that uses it>`
```

- Write API names as Qwik exports them, with their `$` and brackets: `routeLoader$`, `<Link>`,
  `useLocation()`.
- Avoid lists only words someone used. They work as an index: an agent that thinks "route check"
  finds the entry that says `q-route.json`.
- Use lists, not tables: Prettier pads every table cell to the widest one in its column, so one long
  cell rewrites every row.
- Before adding an API name, check that it is exported on main.
