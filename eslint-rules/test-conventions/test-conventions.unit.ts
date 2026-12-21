import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import { testTagsRule } from './tags.mjs';
import { titleKeywordsRule } from './title-keywords.mjs';
import { titleSiblingsRule } from './title-siblings.mjs';
import { titleWordsRule } from './title-words.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

ruleTester.run('title-keywords', titleKeywordsRule, {
  valid: [
    {
      name: 'GIVEN a title with no keyword outside any keyword `describe` THEN it passes',
      code: "test('runs every task', () => {});",
    },
    {
      name: 'GIVEN a subject `describe` holding GIVEN, then WHEN, then THEN THEN it passes',
      code: `
        describe('Cart', () => {
          describe('GIVEN an empty cart', () => {
            describe('WHEN a pen is added', () => {
              test('THEN the cart holds one item', () => {});
            });
          });
        });`,
    },
    {
      name: 'GIVEN nested GIVEN `describe`s THEN it passes',
      code: `
        describe('GIVEN a closed popover', () => {
          describe('GIVEN its first item is disabled', () => {
            test('WHEN the trigger is clicked THEN the second item has focus', () => {});
          });
        });`,
    },
    {
      name: 'GIVEN a test title with the whole chain THEN it passes',
      code: "test('GIVEN an empty cart WHEN a pen is added THEN the cart holds one item', () => {});",
    },
    {
      name: 'GIVEN a test title with a second step after its THEN THEN it passes',
      code: `test("WHEN 'Save' is clicked THEN 'Saving' shows; WHEN the action answers THEN 'Saved' shows", () => {});`,
    },
    {
      name: 'GIVEN a Playwright `describe` with options and a template title THEN it passes',
      code: `
        test.describe('GIVEN /cart/', { tag: '@forms' }, () => {
          test(\`WHEN '\${label}' is clicked THEN the order shows\`, async () => {});
        });`,
    },
    {
      name: 'GIVEN `test.each` with a keyword title THEN it passes',
      code: "test.each([1, 2])('GIVEN %d pens THEN the cart holds them', () => {});",
    },
    {
      name: 'GIVEN a `test.step` title without a keyword inside a keyword test THEN it passes',
      code: `
        test("WHEN 'Pay' is clicked THEN the order shows", async () => {
          await test.step("click 'Pay'", async () => {});
        });`,
    },
  ],
  invalid: [
    {
      name: 'GIVEN a test without a keyword inside a GIVEN `describe` THEN it asks for a keyword',
      code: `
        describe('GIVEN an empty cart', () => {
          test('adds a pen', () => {});
        });`,
      errors: [{ messageId: 'start' }],
    },
    {
      name: 'GIVEN a keyword in the middle of a title THEN it asks for a keyword at the start',
      code: "test('adds a pen WHEN asked', () => {});",
      errors: [{ messageId: 'start' }],
    },
    {
      name: 'GIVEN a GIVEN `describe` inside a WHEN `describe` THEN it reports the GIVEN once',
      code: `
        describe('WHEN a pen is added', () => {
          describe('GIVEN an empty cart', () => {
            test('THEN the cart holds one item', () => {});
          });
        });`,
      errors: [{ messageId: 'givenAfterWhen' }],
    },
    {
      name: 'GIVEN a THEN in a `describe` THEN it reports the `describe` only',
      code: `
        describe('WHEN a pen is added THEN the cart grows', () => {
          test('THEN the cart holds one item', () => {});
        });`,
      errors: [{ messageId: 'thenInDescribe' }],
    },
    {
      name: 'GIVEN a test title with no THEN THEN it asks for one',
      code: "test('WHEN a pen is added', () => {});",
      errors: [{ messageId: 'missingThen' }],
    },
    {
      name: 'GIVEN two THENs in a row THEN it reports them',
      code: "test('WHEN a pen is added THEN the cart grows THEN the total grows', () => {});",
      errors: [{ messageId: 'thenAfterThen' }],
    },
  ],
});

ruleTester.run('title-words', titleWordsRule, {
  valid: [
    {
      name: 'GIVEN a keyword title in plain words THEN it passes',
      code: `test("WHEN 'Pay' is clicked THEN the order shows", () => {});`,
    },
    {
      name: 'GIVEN a hydration word about a React island THEN it passes',
      code: "test('WHEN the island becomes visible THEN React hydrates it', () => {});",
    },
    {
      name: "GIVEN a 'should' title without keywords THEN it passes",
      code: "it('should render the cart', () => {});",
    },
  ],
  invalid: [
    {
      name: "GIVEN 'should' in a keyword title THEN it asks for the present tense",
      code: "test('WHEN a pen is added THEN the cart should grow', () => {});",
      errors: [
        {
          messageId: 'avoid',
          data: { word: 'should', instead: 'the present tense: "THEN the panel opens"' },
        },
      ],
    },
    {
      name: "GIVEN 'route check' in a keyword title THEN it asks for `q-route.json`",
      code: "test('WHEN the route check gets no answer THEN Home stays', () => {});",
      errors: [{ messageId: 'avoid', data: { word: 'route check', instead: '`q-route.json`' } }],
    },
    {
      name: "GIVEN 'client-side navigation' and 'properly' in one title THEN it reports both",
      code: "test('WHEN a client-side navigation runs THEN the cart shows properly', () => {});",
      errors: [
        { messageId: 'avoid', data: { word: 'properly', instead: 'what the reader sees or gets' } },
        { messageId: 'avoid', data: { word: 'client-side navigation', instead: 'SPA navigation' } },
      ],
    },
    {
      name: "GIVEN 'hydration' in a keyword title THEN it asks for resume",
      code: "test('WHEN hydration ends THEN the button works', () => {});",
      errors: [
        { messageId: 'avoid', data: { word: 'works', instead: 'what the reader sees or gets' } },
        {
          messageId: 'avoid',
          data: { word: 'hydration', instead: 'resume: Qwik resumes, it does not hydrate' },
        },
      ],
    },
  ],
});

ruleTester.run('title-siblings', titleSiblingsRule, {
  valid: [
    {
      name: 'GIVEN siblings whose first three words differ THEN it passes',
      code: `
        test('WHEN a pen is added THEN the cart holds one item', () => {});
        test('WHEN a lamp is added THEN the cart holds one item', () => {});`,
    },
    {
      name: 'GIVEN alike titles in different `describe`s THEN it passes',
      code: `
        describe('GIVEN an empty cart', () => {
          test("WHEN 'Pay' is clicked THEN nothing happens", () => {});
        });
        describe('GIVEN a full cart', () => {
          test("WHEN 'Pay' is clicked THEN the order shows", () => {});
        });`,
    },
    {
      name: 'GIVEN siblings that start alike but have no keyword THEN it passes',
      code: `
        test('adds a pen to the cart', () => {});
        test('adds a pen to the order', () => {});`,
    },
  ],
  invalid: [
    {
      name: 'GIVEN two tests that start alike THEN it reports the second',
      code: `
        test("WHEN 'Product' is clicked THEN Home stays", () => {});
        test("WHEN 'Product' is clicked twice THEN the product shows", () => {});`,
      errors: [{ messageId: 'sharedStart', data: { start: "WHEN 'Product' is clicked" } }],
    },
    {
      name: 'GIVEN a `describe` and a test that start alike THEN it reports the second',
      code: `
        describe("WHEN 'Save' is clicked", () => {
          test("THEN 'Saved' shows", () => {});
        });
        test("WHEN 'Save' is clicked twice THEN the action runs once", () => {});`,
      errors: [{ messageId: 'sharedStart', data: { start: "WHEN 'Save' is clicked" } }],
    },
  ],
});

ruleTester.run('tags', testTagsRule, {
  valid: [
    {
      name: 'GIVEN a listed tag on a test THEN it passes',
      code: `test("WHEN 'Pay' is clicked THEN the order shows", { tag: '@cross-browser' }, async () => {});`,
    },
    {
      name: 'GIVEN listed tags on a `describe` THEN it passes',
      code: "test.describe('GIVEN /cart/', { tag: ['@history', '@network'] }, () => {});",
    },
  ],
  invalid: [
    {
      name: 'GIVEN an unlisted tag THEN it reports it',
      code: `test("WHEN 'Pay' is clicked THEN the order shows", { tag: '@slow' }, async () => {});`,
      errors: [{ messageId: 'unknownTag', data: { tag: '@slow' } }],
    },
    {
      name: 'GIVEN one unlisted tag among listed ones THEN it reports that one',
      code: "test.describe('GIVEN /cart/', { tag: ['@history', '@flaky'] }, () => {});",
      errors: [{ messageId: 'unknownTag', data: { tag: '@flaky' } }],
    },
  ],
});
