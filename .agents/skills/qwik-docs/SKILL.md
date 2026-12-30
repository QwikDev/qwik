---
name: qwik-docs
description: Use when writing, modifying, or reviewing Qwik docs content or docs-site code under packages/docs, including docs routes, MDX content, generated LLM outputs, docs build behavior, or docs-specific e2e tests.
---

# Qwik Docs Development

## Fast Path

- For docs content, follow A Concept Page below before changing site mechanics.
- When editing docs scripts, keep generation deterministic and add focused unit coverage for parser,
  path, URL, or output-shape behavior.
- Prefer docs-specific commands from `packages/docs/package.json`.

## A Concept Page

Write for readers who are learning the concept while solving a concrete task. Use this shape unless the page
has a better existing local pattern:

````md
# Concept X

// The need, then the Qwik concept, in one or two plain paragraphs
Applications need X to do Y. In Qwik, X comes in two kinds:

// The two or three choices readers need to understand

1. X: does Y.
2. X': does Y'.

// Named after the concept or API. The default case first

## `API` X

`API` X does Y.

// Complete enough to paste into an app, small enough to scan, with v2 imports

```tsx
import { component$ } from '@qwik.dev/core';

export default component$(() => {
  const x = apiX();

  return <button onClick$={() => doY(x)}>Label</button>;
});
```

// What the example created or changed, and what Qwik tracks, updates or serializes
In this example, `x` is X. Clicking the button does Y, and Qwik updates Z.

// Only for a mental model, a tradeoff or a gotcha that prevents a common mistake
<Note title="Why X?">X does Y because of Z.</Note>

// Collapsed: a deeper, less common or higher-cost case, such as sharing, nesting or async
<LongNote title="Passing X to child components">
When A, X does Y.
</LongNote>

// After the explanation, never in its place
See the [X demo](https://qwik.dev/demo/x/).
````

- Prefer direct sentences over marketing claims or framework jargon. Define Qwik-specific terms before
  relying on them.
- `Note` and `LongNote` come from `packages/docs/src/components/note/note.tsx`.

## Words

Load the `qwik-prose` skill now, for the words to write.

The docs describe what users write and see, so they never use internal names or APIs, except to explain
an error message or the HTML that readers see. Internal means underscore-prefixed exports, the `q:`
attributes that Qwik adds (users write `q:slot`, so it's public), wire files and requests such as
`q-route.json`, and runtime internals such as vnodes and cursors.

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

```bash
pnpm -C packages/docs generate.llms
pnpm -C packages/docs build
```

To run the docs e2e tests, see the Commands section of the `qwik-e2e` skill.

Set `QWIK_LLMS_BASE_URL` only when intentionally testing alternate generated links.

## Stop Conditions

- Stop and run or request the relevant docs build when route generation or static output behavior is
  changed.
