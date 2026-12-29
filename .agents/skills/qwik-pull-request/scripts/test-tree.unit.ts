import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const script = fileURLToPath(new URL('./test-tree.mjs', import.meta.url));
const printTree = (input: string) =>
  execFileSync(process.execPath, [script], { input, encoding: 'utf8' }).trim();

describe('test-tree.mjs', () => {
  test('GIVEN a `for` loop around a `describe` THEN the loop folds, with the `describe` inside it', () => {
    const tree = `
cart.e2e.ts
for (const label of ['Pay', 'Save'])
  describe("WHEN the user clicks '\${label}'")
    + THEN the cart stays
+ THEN the cart opens`;

    expect(printTree(tree)).toBe(
      `
<details open><summary><code>cart.e2e.ts</code></summary><blockquote>
<details open><summary>for (const label of ['Pay', 'Save'])</summary><blockquote>
<details open><summary>WHEN the user clicks '\${label}'</summary><blockquote>
+ THEN the cart stays
</blockquote></details>
</blockquote></details>
+ THEN the cart opens
</blockquote></details>
`.trim()
    );
  });

  test('GIVEN a tree with `//` comments THEN the HTML leaves them out, and the loop still folds', () => {
    const tree = `
cart.e2e.ts // named after the problem
for (const label of ['Pay', 'Save']) // each case
  + WHEN the user clicks '\${label}' THEN \`a // b\` shows // a result`;

    expect(printTree(tree)).toBe(
      `
<details open><summary><code>cart.e2e.ts</code></summary><blockquote>
<details open><summary>for (const label of ['Pay', 'Save'])</summary><blockquote>
+ WHEN the user clicks '\${label}' THEN <code>a // b</code> shows
</blockquote></details>
</blockquote></details>
`.trim()
    );
  });

  test('GIVEN escaped quotes around `//` in a title THEN the title stays whole', () => {
    const tree = String.raw`
cart.e2e.ts
describe("GIVEN \"a // b\" and \"c\" // \"d\"") // a note
  + THEN the cart shows`;

    expect(printTree(tree)).toBe(
      String.raw`
<details open><summary><code>cart.e2e.ts</code></summary><blockquote>
<details open><summary>GIVEN \"a // b\" and \"c\" // \"d\"</summary><blockquote>
+ THEN the cart shows
</blockquote></details>
</blockquote></details>
`.trim()
    );
  });
});
