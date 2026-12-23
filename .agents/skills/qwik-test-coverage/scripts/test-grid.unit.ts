import { execFileSync } from 'node:child_process';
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
| the user submits again | one request goes out |  |
| the user presses the browser's Back button | the cart stays | \`/A/\` renders |
`.trim();

describe('test-grid.mjs', () => {
  test('GIVEN a plan tree THEN it prints a row per action and a column per moment, with an empty cell where no test is planned', () => {
    const tree = `
\`\`\`
cart.e2e.ts
describe("SPA")
  describe("WHEN the user submits the \`<Form>\`")
    describe("WHEN the submit request is in-flight")
      + THEN 'Saving' shows
      + 🤔(1) WHEN the user submits again THEN one request goes out
      ~ goes back -> WHEN the user presses the browser's Back button THEN the cart stays
    describe("WHEN the submit request has answered")
      ✓ THEN 'Saved' shows
      - WHEN the user submits again THEN two requests go out
      + ❌🤔(2)⚠️(B1) WHEN the user presses the browser's Back button THEN \`/A/\` renders
\`\`\``;

    expect(printGrid(tree)).toBe(grid);
  });

  test.for([
    { runner: 'Playwright', file: '  [chromium] › cart.e2e.ts:3:5', separator: ' › ' },
    { runner: 'Vitest', file: 'cart.e2e.ts', separator: ' > ' },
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
      grid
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
| the user presses \`Escape\` | the cart stays |  |
| the user clicks 'Cancel' | the cart stays | \`/A/\` renders |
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
| the user signs out | \`/login/\` renders |  |

\`cart.e2e.ts\` › GIVEN an empty cart

|  | the user opens the menu | the user presses \`Tab\` |
| --- | --- | --- |
| nothing else |  | the menu opens |
| the user clicks 'Cancel' | the menu closes | the cart stays |
| the user signs out | the menu closes |  |
| the user navigates to \`/B/\` | \`/B/\` renders | \`/B/\` renders |
`.trim()
    );
  });

  test('GIVEN moments that share no action THEN it prints no grid', () => {
    const tree = `
cart.e2e.ts
describe("WHEN the user submits the \`<Form>\`")
  describe("WHEN the submit request is in-flight")
    + THEN 'Saving' shows
    + WHEN the user submits again THEN one request goes out
  describe("WHEN the submit request has answered")
    + THEN 'Saved' shows
    + WHEN the user signs out THEN \`/login/\` renders`;

    expect(printGrid(tree)).toBe('');
  });
});
