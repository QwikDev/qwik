import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const script = fileURLToPath(new URL('./test-grid.mjs', import.meta.url));
const printGrid = (input: string) =>
  execFileSync(process.execPath, [script], { input, encoding: 'utf8' }).trim();

const grid = `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request has answered |
| --- | --- | --- |
| nothing else | 'Saving' shows | 'Saved' shows |
| the user submits again | one request goes out | no test |
| the user presses the browser's Back button | the cart stays | \`/A/\` renders |
`.trim();

describe('test-grid.mjs', () => {
  test('GIVEN a plan tree THEN it prints a row per action and a column per moment, and says where there is no test', () => {
    const tree = `
\`\`\`
cart.e2e.ts
describe("SPA")
  describe("WHEN the user submits the \`<Form>\`")
    describe("WHEN the submit request is in-flight")
      + THEN 'Saving' shows
      + 🤔1 WHEN the user submits again THEN one request goes out
      ~ goes back -> WHEN the user presses the browser's Back button THEN the cart stays
    describe("WHEN the submit request has answered")
      ✓ THEN 'Saved' shows
      - WHEN the user submits again THEN two requests go out
      + ❌🤔2,4 WHEN the user presses the browser's Back button THEN \`/A/\` renders
\`\`\``;

    expect(printGrid(tree)).toBe(grid);
  });

  test.for([
    { runner: 'Playwright', file: '  [chromium] › cart.e2e.ts:3:5', separator: ' › ' },
    { runner: 'Vitest', file: 'cart.e2e.ts', separator: ' > ' },
    { runner: 'Vitest for a `.test.ts` file', file: 'cart.test.ts', separator: ' > ' },
  ])('GIVEN the list $runner prints THEN it prints the same grid', ({ file, separator }) => {
    const submits = [file, 'SPA', 'WHEN the user submits the `<Form>`'];
    const inFlight = [...submits, 'WHEN the submit request is in-flight'];
    const answered = [...submits, 'WHEN the submit request has answered'];
    const list = [
      [...inFlight, "THEN 'Saving' shows"],
      [...inFlight, 'WHEN the user submits again THEN one request goes out'],
      [...inFlight, "WHEN the user presses the browser's Back button", 'THEN the cart stays'],
      [...answered, "THEN 'Saved' shows"],
      [...answered, "WHEN the user presses the browser's Back button THEN `/A/` renders"],
    ].map((path) => path.join(separator));

    expect(printGrid(['Listing tests:', ...list, 'Total: 5 tests in 1 file'].join('\n'))).toBe(
      grid.replace('cart.e2e.ts', file.match(/cart\.\w+\.ts/)![0])
    );
  });

  test('GIVEN `for` loops THEN each action gets its own row, and moments with the same outcomes share a column', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  for (const requestOrBundle of ['request', 'bundle'])
    describe("WHEN the submit \${requestOrBundle} is in-flight")
      for (const action of ['presses \`Escape\`', "clicks 'Cancel'"])
        + WHEN the user \${action} THEN the cart stays
  describe("WHEN the submit request has answered")
    + WHEN the user clicks 'Cancel' THEN \`/A/\` renders`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight<br>the submit bundle is in-flight | the submit request has answered |
| --- | --- | --- |
| the user presses \`Escape\` | the cart stays | no test |
| the user clicks 'Cancel' | the cart stays | \`/A/\` renders |
| the user submits the \`<Form>\` again | no test | no test |
`.trim()
    );
  });

  test('GIVEN a loop over pairs THEN each title gets both values of its pair', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  for (const [moment, currentRoute] of [['is in-flight', "the cart"], ['has answered', '\`/A/\`']])
    describe("WHEN the submit request \${moment}")
      + WHEN the user presses the browser's Back button THEN \${currentRoute} renders`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request has answered |
| --- | --- | --- |
| the user presses the browser's Back button | the cart renders | \`/A/\` renders |
| the user submits the \`<Form>\` again | no test | no test |
`.trim()
    );
  });

  test('GIVEN a tree with `//` comments THEN the grid leaves them out', () => {
    const tree = `
cart.e2e.ts // named after the problem
describe("WHEN the user submits the \`<Form>\`") // what they do
  for (const [moment, currentRoute] of [['is in-flight', "the cart"], ['has answered', '\`/A/\`']]) // each case beside its result
    describe("WHEN the submit request \${moment}")
      + WHEN the user presses the browser's Back button THEN \${currentRoute} renders // a result`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request has answered |
| --- | --- | --- |
| the user presses the browser's Back button | the cart renders | \`/A/\` renders |
| the user submits the \`<Form>\` again | no test | no test |
`.trim()
    );
  });

  test('GIVEN two moments that only differ after a second WHEN THEN each gets its own column', () => {
    const tree = `
navigation.e2e.ts
describe("WHEN the user navigates to \`/B/\`")
  for (const [request, currentRoute] of [['\`q-loader\` request', '\`/A/\`'], ["component's bundle", '\`/B/\`']])
    describe("WHEN the \${request} is in-flight")
      + WHEN the user navigates to \`/C/\` THEN \`/C/\` renders; WHEN the user goes back THEN \${currentRoute} renders`;

    expect(printGrid(tree)).toBe(
      `
\`navigation.e2e.ts\` › WHEN the user navigates to \`/B/\`

|  | the \`q-loader\` request is in-flight | the component's bundle is in-flight |
| --- | --- | --- |
| the user navigates to \`/C/\` | \`/C/\` renders; WHEN the user goes back THEN \`/A/\` renders | \`/C/\` renders; WHEN the user goes back THEN \`/B/\` renders |
| the user navigates to \`/B/\` again | no test | no test |
`.trim()
    );
  });

  test('GIVEN a loop over a name that ends in `$` THEN the grid shows the whole name', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  for (const api of ['\`onGet\`', '\`routeLoader$\`'])
    + WHEN the submit request is in-flight WHEN the \${api} throws THEN the cart stays
    + WHEN the submit request has answered WHEN the \${api} throws THEN \`/A/\` renders`;

    expect(printGrid(tree)).toContain(
      '| the `routeLoader$` throws | the cart stays | `/A/` renders |'
    );
  });

  test('GIVEN more tests under an action THEN its cell shows the outcome and counts the others', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  describe("WHEN the submit request is in-flight")
    describe("WHEN the user navigates to \`/B/\`")
      + THEN only \`/B/\` renders; WHEN the user presses the browser's Back button THEN the cart renders
      + WHEN the request then fails THEN \`/B/\` stays
  describe("WHEN the submit request has answered")
    + WHEN the user navigates to \`/B/\` THEN \`/B/\` renders`;

    expect(printGrid(tree)).toContain(
      "| the user navigates to `/B/` | only `/B/` renders; WHEN the user presses the browser's Back button THEN the cart renders (+1) | `/B/` renders |"
    );
  });

  test('GIVEN a nested GIVEN THEN its tests join the grid of the block above it', () => {
    const tree = `
cart.e2e.ts
describe("GIVEN a cart with a \`<Form>\`")
  describe("WHEN the user submits the \`<Form>\`")
    describe("WHEN the submit request is in-flight")
      + WHEN the user submits again THEN one request goes out
    describe("WHEN the submit request has answered")
      + WHEN the user submits again THEN two requests go out
  describe("GIVEN a counter in the cart")
    describe("WHEN the user submits the \`<Form>\`")
      for (const moment of ['is in-flight', 'has answered'])
        + WHEN the submit request \${moment} WHEN the user clicks the counter THEN it goes up`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request has answered |
| --- | --- | --- |
| the user submits again | one request goes out | two requests go out |
| the user clicks the counter | it goes up | it goes up |
`.trim()
    );
  });

  test('GIVEN a title that joins several steps THEN each step gets its own place in the grid', () => {
    const tree = `
cart.e2e.ts
describe("GIVEN a cart with a \`<Form>\`")
  describe("WHEN the user submits the \`<Form>\`")
    + WHEN the submit request is in-flight, and the user clicks 'Cancel' THEN the cart stays
    + WHEN the submit request has answered, and the user clicks 'Cancel' THEN \`/A/\` renders
  + WHEN the user submits the \`<Form>\`, the submit request is in-flight, and the user signs out THEN \`/login/\` renders
describe("GIVEN an empty cart")
  describe("WHEN the user opens the menu")
    + WHEN the user clicks 'Cancel' THEN the menu closes
    + WHEN the user signs out THEN the menu closes
  + WHEN the user opens the menu, then navigates to \`/B/\` THEN \`/B/\` renders
  describe("WHEN the user presses \`Tab\`")
    + WHEN the user clicks 'Cancel' THEN the cart stays
    + THEN the menu opens
  + WHEN the user presses \`Tab\`, then navigates to \`/B/\` THEN \`/B/\` renders`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request has answered |
| --- | --- | --- |
| the user clicks 'Cancel' | the cart stays | \`/A/\` renders |
| the user signs out | \`/login/\` renders | no test |
| the user submits the \`<Form>\` again | no test | no test |

\`cart.e2e.ts\` › GIVEN an empty cart

|  | the user opens the menu | the user presses \`Tab\` |
| --- | --- | --- |
| nothing else | no test | the menu opens |
| the user clicks 'Cancel' | the menu closes | the cart stays |
| the user signs out | the menu closes | no test |
| the user navigates to \`/B/\` | \`/B/\` renders | \`/B/\` renders |
`.trim()
    );
  });

  test('GIVEN moments that share no action THEN it says which actions each moment has no test for', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  describe("WHEN the submit request is in-flight")
    + THEN 'Saving' shows
    + WHEN the user submits again THEN one request goes out
  describe("WHEN the submit request has answered")
    + THEN 'Saved' shows
    + WHEN the user signs out THEN \`/login/\` renders`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request has answered |
| --- | --- | --- |
| nothing else | 'Saving' shows | 'Saved' shows |
| the user submits again | one request goes out | no test |
| the user signs out | no test | \`/login/\` renders |
`.trim()
    );
  });

  test('GIVEN titles that join an action and what follows it THEN each moment gets a column, a failure too', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`, and the submit request is in-flight")
  + WHEN the user submits again THEN one request goes out
+ WHEN the user submits the \`<Form>\`, and the submit request fails THEN 'Not saved' shows`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | the submit request is in-flight | the submit request fails |
| --- | --- | --- |
| nothing else | no test | 'Not saved' shows |
| the user submits again | one request goes out | no test |
`.trim()
    );
  });

  test('GIVEN a second action in a title that does not say when THEN its column says so', () => {
    const tree = `
popover.e2e.ts
describe("GIVEN a closed popover")
  + WHEN the user clicks the trigger THEN the panel opens
  + WHEN the user clicks the trigger, then presses \`Escape\` THEN the panel closes
describe("GIVEN a popover that is open on page load")
  + THEN the panel shows`;

    expect(printGrid(tree)).toBe(
      `
\`popover.e2e.ts\` › WHEN the user clicks the trigger

|  | at a moment the tests do not name |
| --- | --- |
| nothing else | the panel opens |
| the user presses \`Escape\` | the panel closes |
| the user clicks the trigger again | no test |
`.trim()
    );
  });

  test('GIVEN two starting states THEN each one gets a column', () => {
    const tree = `
popover.e2e.ts
describe("GIVEN a closed popover")
  + WHEN the user clicks the trigger THEN the panel opens; WHEN the user clicks the trigger again THEN the panel closes
describe("GIVEN a popover that is open on page load")
  + WHEN the user clicks the trigger THEN the panel closes; WHEN the user clicks the trigger again THEN the panel opens
  + WHEN the user clicks outside the panel, then clicks the trigger THEN the panel opens`;

    expect(printGrid(tree)).toBe(
      `
\`popover.e2e.ts\`

|  | a closed popover | a popover that is open on page load |
| --- | --- | --- |
| the user clicks the trigger | the panel opens; WHEN the user clicks the trigger again THEN the panel closes | the panel closes; WHEN the user clicks the trigger again THEN the panel opens |
| the user clicks outside the panel, then clicks the trigger | no test | the panel opens |
`.trim()
    );
  });

  test('GIVEN two situations with few actions in common THEN no grid compares them', () => {
    const tree = `
popover.e2e.ts
describe("GIVEN a popover in a \`<form>\`")
  + WHEN the user clicks the trigger THEN the \`<form>\` is not submitted; WHEN the user clicks the trigger again THEN the panel closes
  + WHEN the user presses \`Enter\`, then \`Tab\` THEN the panel stays closed
describe("GIVEN a popover in a layout")
  + WHEN the user clicks the trigger THEN the panel opens; WHEN the user navigates to \`/B/\` THEN the panel closes
  + WHEN the user reloads \`/A/\`, then clicks the trigger THEN the panel opens
  + WHEN the user goes offline, then clicks the trigger THEN the panel opens`;

    expect(printGrid(tree)).toBe('');
  });

  test('GIVEN a named moment, and an action that does not say when THEN only the named moment says that it has no test', () => {
    const tree = `
popover.e2e.ts
describe("WHEN the user clicks the trigger")
  describe("WHEN the panel is open")
    + WHEN the user clicks the trigger again THEN the panel closes
  + WHEN the user presses \`Escape\` THEN the panel closes`;

    expect(printGrid(tree)).toBe(
      `
\`popover.e2e.ts\` › WHEN the user clicks the trigger

|  | the panel is open | at a moment the tests do not name |
| --- | --- | --- |
| the user clicks the trigger again | the panel closes |  |
| the user presses \`Escape\` | no test | the panel closes |
`.trim()
    );
  });

  test('GIVEN an action that a test follows in one situation only THEN it is not listed as the last one', () => {
    const tree = `
popover.e2e.ts
describe("GIVEN a popover in a \`<form>\`")
  + WHEN the user clicks the trigger THEN the \`<form>\` is not submitted
describe("GIVEN a popover in a layout")
  + WHEN the user clicks the trigger THEN the panel opens; WHEN the user navigates to \`/B/\` THEN the panel closes`;

    expect(printGrid(tree)).not.toContain('No test acts after');
  });

  test('GIVEN one starting state, and an action that nothing follows THEN it says so', () => {
    const tree = `
popover.e2e.ts
describe("GIVEN a closed popover")
  + WHEN the user clicks the trigger THEN the panel opens
  + WHEN the user hovers the trigger THEN the panel stays closed`;

    expect(printGrid(tree)).toBe(
      `
\`popover.e2e.ts\`

- Only one starting state: a closed popover
- No test acts after: the user clicks the trigger; the user hovers the trigger
`.trim()
    );
  });

  test('GIVEN a loop over numbers and booleans THEN each value keeps its place in its case', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  for (const [count, isSaved] of [[1, true], [2, false]])
    describe("WHEN request \${count} has answered")
      + WHEN the user signs out THEN the cart is saved: \${isSaved}`;

    expect(printGrid(tree)).toBe(
      `
\`cart.e2e.ts\` › WHEN the user submits the \`<Form>\`

|  | request 1 has answered | request 2 has answered |
| --- | --- | --- |
| the user signs out | the cart is saved: true | the cart is saved: false |
| the user submits the \`<Form>\` again | no test | no test |
`.trim()
    );
  });

  test.for([
    { reason: 'a value that is not a literal', loop: 'for (const key of [KEY])' },
    { reason: 'a value with a dynamic part', loop: 'for (const key of [`${prefix}-a`])' },
    { reason: 'a list kept in a variable', loop: 'for (const key of KEYS)' },
    { reason: 'a case with a missing value', loop: "for (const [key, route] of [['a']])" },
    { reason: 'no case', loop: 'for (const key of [])' },
  ])('GIVEN a loop with $reason THEN it fails and names the loop', ({ loop }) => {
    const input = `cart.e2e.ts\n${loop}\n  + WHEN the user presses \${key} THEN the cart closes`;
    const { status, stderr } = spawnSync(process.execPath, [script], { input, encoding: 'utf8' });

    expect(status).toBe(1);
    expect(stderr).toContain(loop);
  });

  test('GIVEN use case IDs, a renamed test and a moved one THEN the grid shows only their titles', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  describe("WHEN the submit request is in-flight")
    + D1.2 THEN 'Saving' shows
    + 🤔1 D1.3 WHEN the user submits again THEN one request goes out
    ~ D2.1 WHEN the user presses the browser's Back button THEN the cart stays (moved from menu.e2e.ts)
  describe("WHEN the submit request has answered")
    + D1.4 THEN 'Saved' shows
    ~ goes back -> D2.2 WHEN the user presses the browser's Back button THEN \`/A/\` renders`;

    expect(printGrid(tree)).toBe(grid);
  });

  test('GIVEN `//` and `->` inside backticks THEN the grid keeps them', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`") // a note
  describe("WHEN the submit request has answered")
    + WHEN the user types \`a -> b\` THEN \`a // b\` shows // a note`;

    expect(printGrid(tree)).toContain('| the user types `a -> b` | `a // b` shows |');
  });
});
