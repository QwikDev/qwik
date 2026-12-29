---
name: qwik-docs
description: Use when writing, modifying, or reviewing Qwik docs content or docs-site code under packages/docs, including docs routes, MDX content, generated LLM outputs, docs build behavior, or docs-specific e2e tests, and whenever text describes how Qwik starts on the client, since it resumes and never hydrates.
---

# Qwik Docs Development

## Fast Path

1. Identify whether the change is docs content, route/layout code, API docs surfacing, generated LLM
   output, search/indexing, or deployment behavior.
2. For docs content, follow the writing style below before changing site mechanics.
3. When editing docs scripts, keep generation deterministic and add focused unit coverage for parser,
   path, URL, or output-shape behavior.
4. Prefer docs-specific commands from `packages/docs/package.json`.

## Writing Style

Write Qwik docs for readers who are learning the concept while solving a concrete task.

- Start with the user need and the Qwik concept in one or two plain paragraphs.
- Split the page into short sections named after the concept or API, such as `useSignal()`,
  `Passing signals to child components`, or `Nested objects and arrays`.
- Explain the default case first, then reveal deeper, less common, or higher-cost cases later, this is done in a note block. There is short and long form notes in MDX.
- Use complete, minimal examples with current v2 imports from `@qwik.dev/core`.
- After each example, state what the example created or changed and what Qwik tracks, updates, or
  serializes.
- Prefer direct sentences over marketing claims or framework jargon. Define Qwik-specific terms
  before relying on them.
- Use notes sparingly for important mental models, tradeoffs, or pitfalls, such as avoiding store
  destructuring or using `function` when a store method needs `this`.
- Keep examples small enough to scan, but complete enough to paste into a demo or fixture.
- Link demos after the core explanation; do not make the link carry the explanation.

## Words

Load the `qwik-prose` skill now, for the words to write.

The docs describe what users write and see, so they never use internal names or APIs, except to explain
an error message or the HTML that readers see. Internal means underscore-prefixed exports, the `q:`
attributes that Qwik adds (users write `q:slot`, so it's public), wire files and requests such as
`q-route.json`, and runtime internals such as vnodes and cursors.

## Content Pattern

For concept docs, use this shape unless the page has a better existing local pattern:

1. State the problem and divide the concept into the two or three choices users need to understand.
2. Show the simplest API with a complete code example.
3. Explain the important variable or object in the example in one short paragraph.
4. Add a sharing, nesting, async, or advanced section only after the default case is clear.
5. Include a short note for automatic tracking, serialization, or performance tradeoffs when that
   knowledge prevents common mistakes.

## Source Map

- Docs routes and MDX: `packages/docs/src/routes/`
- Docs components: `packages/docs/src/components/`
- LLM generator: `packages/docs/scripts/generate-llms.ts`
- Docs e2e: `e2e/docs-e2e/tests/`
- Generated docs build output: `packages/docs/dist/`
- Web fonts: `packages/docs/src/font-faces.ts` inlines the `*-subset-*` fonts from
  `packages/docs/src/media/fonts/` and links the `*-latin-*` files for the remaining characters.
  Regenerate a subset with fontTools:
  `pyftsubset <latin file> --unicodes="<subsetUnicodeRange>" --layout-features='*' --flavor=woff2 --output-file=<subset file>`,
  then keep `restOfLatinUnicodeRange` equal to the rest of the Latin file's characters.

## LLM Output Rules

The docs build can generate:

- `dist/llms.txt`
- `dist/llms-ctx.txt`
- `dist/llms-ctx-full.txt`
- curated markdown mirrors under `dist/docs/`

Do not hand-edit generated files in `packages/docs/dist/`. Edit docs source or
`packages/docs/scripts/generate-llms.ts`, and regenerate only when verification needs the output.

Keep `llms.txt` and MCP on the same complete manifest. `createLlmsManifest()` finds documentation and
API pages by itself; its curated entries give their order, richer descriptions, and additional
landing pages.

## Verification

Use the narrowest relevant command:

```bash
pnpm -C packages/docs generate.llms
pnpm -C packages/docs build
```

To run the docs e2e tests, see the Commands section of the `qwik-e2e` skill.

Set `QWIK_LLMS_BASE_URL` only when intentionally testing alternate generated links.

## Stop Conditions

- Stop and run or request the relevant docs build when route generation or static output behavior is
  changed.

## No Hydration Terminology

The Resumability and Preloading sections of `.agents/glossary/core.md` list the words to write, and
the hydration words each one replaces.

### Allowed Mentions

The word "hydration" may appear only when explicitly contrasting Qwik with hydration-based
frameworks, and the sentence must make clear that hydration is what other frameworks do and what
Qwik avoids. For example: "Unlike frameworks that hydrate on the client, Qwik resumes from
serialized state."

React islands in `@qwik.dev/react` are the one exception: React, not Qwik, hydrates them, so "React
hydrates the island" is right.
