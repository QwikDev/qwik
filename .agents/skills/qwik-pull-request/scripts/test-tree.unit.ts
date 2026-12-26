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
});
