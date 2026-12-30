import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const script = fileURLToPath(new URL('./test-repeats.mjs', import.meta.url));
const listRepeats = (input: string) =>
  execFileSync(process.execPath, [script], { input, encoding: 'utf8' }).trim();

describe('test-repeats.mjs', () => {
  test('GIVEN a block for each case, with the same titles THEN it lists each title with its lines', () => {
    const tree = `cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  describe("WHEN the submit request is in-flight")
    + THEN the cart stays on screen
    + ❌🤔1,3 WHEN the user signs out THEN the cart stays (today, it closes)
  describe("WHEN the submit request has answered")
    + THEN the cart stays on screen
    + WHEN the user signs out THEN \`/login/\` renders`;

    expect(listRepeats(tree)).toBe(
      `
\`cart.e2e.ts\`
- lines 4, 7: THEN the cart stays on screen
- lines 5, 8: WHEN the user signs out
`.trim()
    );
  });

  test('GIVEN a tree with `//` comments THEN the list leaves them out', () => {
    const tree = `cart.e2e.ts // named after the problem
describe("GIVEN a cart")
  describe("WHEN the user signs out") // what they do
    + THEN \`/login/\` renders // a result
  describe("WHEN the session expires")
    + THEN \`/login/\` renders`;

    expect(listRepeats(tree)).toBe('`cart.e2e.ts`\n- lines 4, 6: THEN `/login/` renders');
  });

  test('GIVEN tests side by side that start with the same steps THEN it lists the longest start they share', () => {
    const tree = `cart.e2e.ts
describe("GIVEN a cart")
  + GIVEN a coupon WHEN the user submits the \`<Form>\`, and the request is aborted THEN the cart stays
  + GIVEN a coupon WHEN the user submits the \`<Form>\`, and the request redirects THEN \`/A/\` renders`;

    expect(listRepeats(tree)).toBe(
      `
\`cart.e2e.ts\`
- lines 3, 4: GIVEN a coupon WHEN the user submits the \`<Form>\`
`.trim()
    );
  });

  test('GIVEN the same loop twice THEN it lists the loop', () => {
    const tree = `cart.e2e.ts
describe("GIVEN a cart")
  for (const key of ['\`Enter\`', '\`Escape\`'])
    + WHEN the user presses \${key} THEN the cart closes
  describe("WHEN the user opens the menu")
    + THEN the menu shows
    for (const key of ['\`Enter\`', '\`Escape\`'])
      + WHEN the user holds \${key} THEN the menu closes`;

    expect(listRepeats(tree)).toBe(
      `
\`cart.e2e.ts\`
- lines 3, 7: for (const key of ['\`Enter\`', '\`Escape\`'])
`.trim()
    );
  });

  test('GIVEN the same title under two top GIVENs, a loop beside them, or another file THEN it says that nothing repeats', () => {
    const tree = `cart.e2e.ts
describe("GIVEN an SPA")
  + WHEN the user signs out THEN \`/login/\` renders
describe("GIVEN an MPA")
  + WHEN the user signs out THEN \`/login/\` renders
for (const role of ['a guest', 'an admin'])
  + GIVEN \${role} THEN the cart renders
  + WHEN the user signs out THEN \`/login/\` renders
menu.e2e.ts
describe("GIVEN an SPA")
  + WHEN the user signs out THEN \`/login/\` renders`;

    expect(listRepeats(tree)).toBe('Nothing repeats.');
  });

  test('GIVEN a removed test and its renamed version THEN only the new name counts', () => {
    const tree = `cart.e2e.ts
describe("GIVEN a cart")
  - WHEN the user signs out THEN the cart closes
  ~ signs out -> WHEN the user signs out THEN \`/login/\` renders`;

    expect(listRepeats(tree)).toBe('Nothing repeats.');
  });

  test('GIVEN `describe` titles that start with the same step THEN it lists the step', () => {
    const tree = `cart.e2e.ts
describe("GIVEN a cart")
  describe("GIVEN a coupon WHEN the user submits the \`<Form>\`")
    + THEN the total drops
  describe("GIVEN a coupon WHEN the user signs out")
    + THEN \`/login/\` renders`;

    expect(listRepeats(tree)).toBe('`cart.e2e.ts`\n- lines 3, 5: GIVEN a coupon');
  });

  test('GIVEN the same title with a use case ID, or moved from another file THEN it lists the title', () => {
    const tree = `cart.e2e.ts
describe("GIVEN a cart")
  + D1.2 THEN the cart renders
  + 🤔1 D1.3 THEN the cart renders
  ~ THEN the cart renders (moved from menu.e2e.ts)`;

    expect(listRepeats(tree)).toBe('`cart.e2e.ts`\n- lines 3, 4, 5: THEN the cart renders');
  });

  test('GIVEN `->` in the code of two new tests THEN it lists the step they share', () => {
    const tree = `module.unit.ts
describe("transform")
  + GIVEN a module WHEN it has \`a -> b\` THEN it returns X
  ~ old name -> GIVEN a module WHEN it has \`c -> d\` THEN it returns Y`;

    expect(listRepeats(tree)).toBe('`module.unit.ts`\n- lines 3, 4: GIVEN a module');
  });

  test('GIVEN code that differs only after `//` THEN it says that nothing repeats', () => {
    const tree = `module.unit.ts
describe("transform")
  + GIVEN \`x // first\` THEN it returns X // a note
  + GIVEN \`x // second\` THEN it returns Y`;

    expect(listRepeats(tree)).toBe('Nothing repeats.');
  });

  test('GIVEN a file name as the title of two tests THEN it lists the title under its own file', () => {
    const tree = `module.unit.ts
describe("filenames")
  + cart.e2e.ts
  + cart.e2e.ts`;

    expect(listRepeats(tree)).toBe('`module.unit.ts`\n- lines 3, 4: cart.e2e.ts');
  });
});
