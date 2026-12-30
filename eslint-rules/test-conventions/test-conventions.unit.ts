import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import { testTagsRule } from './tags.mjs';
import { titleKeywordsRule } from './title-keywords.mjs';
import { titleWordsRule } from './title-words.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

ruleTester.run('title-keywords', titleKeywordsRule, {
  valid: [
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
      name: 'GIVEN GIVENs under a WHEN `describe` THEN it passes',
      code: `
        describe('WHEN a pen is added', () => {
          describe('GIVEN a full cart', () => {
            test('THEN the cart stays the same', () => {});
          });
          test('GIVEN a coupon WHEN the coupon is applied THEN the total drops', () => {});
        });`,
    },
    {
      name: 'GIVEN a `describe` title joined with `+` in a loop THEN it passes',
      code: `
        for (const item of ['pen', 'cup']) {
          describe('WHEN a ' + item + ' is added', () => {
            test('THEN the cart holds one item', () => {});
          });
        }`,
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
        test.describe('GIVEN /cart/', { tag: '@cross-browser' }, () => {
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
      name: 'GIVEN a GIVEN after a THEN THEN it reports the GIVEN',
      code: "test('WHEN a pen is added THEN the cart grows; GIVEN a coupon THEN the total drops', () => {});",
      errors: [{ messageId: 'givenAfterThen' }],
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
      name: 'GIVEN a test title joined with `+` and no THEN THEN it asks for one',
      code: "test('WHEN a ' + item + ' is added', () => {});",
      errors: [{ messageId: 'missingThen' }],
    },
    {
      name: 'GIVEN a `test.each` table with no THEN in its title THEN it asks for one',
      code: "test.each`count ${1}`('WHEN $count pens are added', () => {});",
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

describe.skip('titles without keywords', () => {
  ruleTester.run('title-keywords', titleKeywordsRule, {
    valid: [],
    invalid: [
      {
        name: 'GIVEN a test title without GIVEN, WHEN or THEN THEN it asks for them',
        code: "test('runs every task', () => {});",
        errors: [{ messageId: 'start' }],
      },
    ],
  });
  ruleTester.run('title-words', titleWordsRule, {
    valid: [],
    invalid: [
      {
        name: "GIVEN a title that starts with 'should' THEN it asks for the present tense",
        code: "it('should render the cart', () => {});",
        errors: [
          {
            messageId: 'avoid',
            data: { word: 'should', instead: 'the present tense: "THEN the panel opens"' },
          },
        ],
      },
    ],
  });
});

ruleTester.run('tags', testTagsRule, {
  valid: [
    {
      name: 'GIVEN a listed tag on a test THEN it passes',
      code: `test("WHEN 'Pay' is clicked THEN the order shows", { tag: '@cross-browser' }, async () => {});`,
    },
    {
      name: 'GIVEN a listed tag on a `describe` THEN it passes',
      code: "test.describe('GIVEN /cart/', { tag: ['@cross-browser'] }, () => {});",
    },
    {
      name: 'GIVEN a listed tag, a package name and a file name in a title THEN it passes',
      code: "test('GIVEN @qwik.dev/core and error@layout THEN the cart shows @cross-browser', () => {});",
    },
    {
      name: 'GIVEN a tag with a dynamic part in a title THEN it passes',
      code: "test(`THEN the cart opens @cross-${suffix}`, () => {}); test('THEN it closes @cross-' + suffix, () => {}); test(`THEN it stays @${prefix}-browser`, () => {});",
    },
  ],
  invalid: [
    {
      name: 'GIVEN an unlisted tag THEN it reports it',
      code: `test("WHEN 'Pay' is clicked THEN the order shows", { tag: '@history' }, async () => {});`,
      errors: [{ messageId: 'unknownTag', data: { tag: '@history' } }],
    },
    {
      name: 'GIVEN a listed tag and an unlisted tag THEN it reports the unlisted tag',
      code: "test.describe('GIVEN /cart/', { tag: ['@cross-browser', '@flaky'] }, () => {});",
      errors: [{ messageId: 'unknownTag', data: { tag: '@flaky' } }],
    },
    {
      name: 'GIVEN an unlisted tag in a title THEN it reports it',
      code: "test('THEN the cart opens @flaky', () => {});",
      errors: [{ messageId: 'unknownTag', data: { tag: '@flaky' } }],
    },
    {
      name: 'GIVEN unlisted tags followed by `$` or `{` in a title THEN it reports them',
      code: "test('THEN the cart opens @flaky$', () => {}); test('THEN it closes @slow{', () => {});",
      errors: [
        { messageId: 'unknownTag', data: { tag: '@flaky' } },
        { messageId: 'unknownTag', data: { tag: '@slow' } },
      ],
    },
    {
      name: 'GIVEN unlisted tags in template literals THEN it reports them',
      code: "test('THEN the cart opens', { tag: [`@flaky`] }, () => {}); test('THEN it closes', { tag: `@slow` }, () => {});",
      errors: [
        { messageId: 'unknownTag', data: { tag: '@flaky' } },
        { messageId: 'unknownTag', data: { tag: '@slow' } },
      ],
    },
    {
      name: "GIVEN an unlisted tag under a `'tag'` or `['tag']` key THEN it reports it",
      code: "test('THEN the cart opens', { 'tag': '@flaky' }, () => {}); test('THEN it closes', { ['tag']: '@slow' }, () => {});",
      errors: [
        { messageId: 'unknownTag', data: { tag: '@flaky' } },
        { messageId: 'unknownTag', data: { tag: '@slow' } },
      ],
    },
  ],
});
