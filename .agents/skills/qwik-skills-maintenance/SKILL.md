---
name: qwik-skills-maintenance
description: Use when editing Qwik's AI agent guidance (AGENTS.md, CLAUDE.md, .agents/skills, .agents/glossary), adding or changing rules, skills or glossary words, when the user or a review corrects a word in a test name, plan, PR or issue, keeping AI guidance from going stale, or updating assistant setup docs.
---

# Qwik Skills Maintenance

Use this skill for `AGENTS.md`, `.agents/skills/**`, `.agents/shared-sections.md`,
`.agents/glossary/**`, the AI Assistants section of `CONTRIBUTING.md`, and rule-vs-skill questions.
Also use it at the end of a code task when source inspection proves a loaded skill, reference or
glossary entry is stale.

## Source Map

- Repo-wide guidance and always-on rules: root `AGENTS.md`, edited by hand.
- `CLAUDE.md`: the single line `@AGENTS.md`. Keep it that way so both agents read one file.
- Skills: `.agents/skills/<name>/SKILL.md`, long notes in `references/`. Codex reads this folder;
  `.claude/skills` is a committed symlink to it for Claude Code.
- Sections that several skills write: `.agents/shared-sections.md`, kept as Shared Sections below
  says.
- Shared words: `.agents/glossary/general.md` and `<package>.md`, kept as Glossary below says.
- Human setup: the AI Assistants section of `CONTRIBUTING.md`.

## Rule And Skill Workflow

- For a new always-on policy, add or update a section under Rules in `AGENTS.md`. Keep it short:
  every session loads it.
- Keep a new durable lesson in the most specific skill or reference that future agents are likely
  to load. Keep package-specific details out of `AGENTS.md` unless they affect most tasks.
- Write each rule once, in the skill that owns its subject. Another skill that needs it names the
  section and repeats nothing, since a copy goes stale: "as the Test Trees section of the
  `qwik-pull-request` skill says". A test checks that the section exists. A skill never repeats
  `AGENTS.md`, or points back to it: every session has it loaded.
- Loading a skill reads its `SKILL.md` only, not the files or the skills it names. When an agent needs
  one, tell it to read that file, and when: "Read `<file>` in full now". When it's only needed in some
  cases, start with the case: "When the change fixes a security problem, …".
- Add a lesson to a skill only when it generalizes to future tasks. Keep single-PR specifics (one
  module's protocol, one fix's mechanics) in the code and its tests.
- Write lessons prescriptively: the invariants to keep, the traps that cause false passes, where
  things live, and how to verify, rather than how the code works today. Leave out "don't do X" for
  anything a test already enforces.
- For long notes, add a `references/` file only when progressive disclosure keeps the skill body
  smaller and clearer.
- For a new skill, add its folder under `.agents/skills/` with a `qwik-` name and a
  trigger-oriented `description`, and add a row to the Skill Selection table in `AGENTS.md`.
- Treat command execution policy as a separate native format from prose guidance. Do not translate
  `AGENTS.md` guidance into command-policy files just because the target tool calls them "rules".

## Freshness Workflow

When an agent uses a skill and current source contradicts it:

1. Finish the user's product-code task first unless the guidance defect blocks the task.
2. Update the narrowest file that was wrong.
3. Prefer replacing stale details over appending another long lesson.
4. Keep history-derived guidance behavioral and durable.
5. Mention the guidance update in the final response so reviewers know why the guidance changed.

## Shared Sections

- A section goes in `.agents/shared-sections.md` once two skills write it, and leaves their own files.
- When the user says that a point is irrelevant, repeated or in the wrong place, fix the rule that let
  it in, in the same turn. Prefer making a rule clearer or removing one to adding one.
- The same goes for the guidance itself: only what changes what an agent does, once, the most
  important first.

## Glossary

The glossary's `README.md` says what each file holds, where the words apply, how to look one up and how
to choose one. This section says how to change them.

### When To Update

- **The user or a review corrects a word**, in chat or on GitHub, in a test name, plan, PR, issue or
  docs: in the same turn and without being asked, add the right word to ✅ and the corrected one to
  ❌, in its entry or a new one. Then fix the word everywhere else the current work uses it.
- **A public API is added, renamed or removed:** add, rename or remove its entry.
- **Two words compete for one concept** in names or docs: ask the maintainer which one to keep, and
  add the other to ❌.
- **No entry covers a concept:** choose its word by the Choosing Words rules of the glossary's
  `README.md`, and add the entry.
- **A package has no file yet:** add `<package>.md` and list it in `README.md`.

### Entries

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
- Nouns come first and verbs last, in ✅ and in ❌. A verb is what the entry does (a `routeLoader$`
  redirects) or, when it does nothing itself, what someone does with it (clicks a `<Link>`). Write
  it in the third person, and only for entries that titles use as an event.
- When someone corrects a verb, add it to the entry of the noun it goes with, not as its own entry.
- Every entry has a ❌; an entry with nothing to avoid doesn't belong.
- ❌ never lists the term of an unrelated entry: `full page reload` has its own, so it stays out of
  MPA navigation's ❌. Two entries for one mechanism at different levels may list each other, so a
  test picks the level it checks: hovering and `pointerenter`, `.cacheControl()` and
  `Cache-Control`.
- Broad words go under ❌ of each precise entry they stand in for: navigation under SPA and MPA
  navigation, request under `q-route.json` and the `q-loader` request, loader under blocking and
  streamed `routeLoader$`.
- Words from another layer that a section needs go under a `###` sub-heading at the end of that
  section, such as Browser under core.md's Preloading.
- One term per entry: `<Link>` and `<a>`, or `routeAction$` and `<Form>`, get an entry each.
- Apply a correction to every entry it fits, not only the one where it came up.
- Put an entry in the file of the Qwik package whose tests use it, or in `general.md` when every
  package does: people, UX, DX and AX with their areas, performance, releases. Browser and web
  platform words go in a Browser section of that file, as `router.md` does for navigation.
- Check each API name against the exports or the `*.api.md` reports on main before adding it.

### Keeping Tools In Step

- A word that is wrong in every test title also goes in
  `eslint-rules/test-conventions/title-words.mjs`, with a case in its unit test.
- `.agents/guidance.unit.ts` checks the entries' form, that their code terms exist in the source, and
  that every public export has an entry. An export with no word to avoid goes on that file's skip
  list instead.

## Verification

```bash
pnpm vitest run .agents eslint-rules
pnpm prettier --check AGENTS.md CLAUDE.md CONTRIBUTING.md .agents
git diff --check
```

`.agents/guidance.unit.ts` checks that the Skill Selection table matches the skill folders, and that
every skill, and every section of a skill, named in the guidance exists.

## Stop Conditions

- Stop if current Claude Code or Codex docs contradict the Source Map, and update it first.
