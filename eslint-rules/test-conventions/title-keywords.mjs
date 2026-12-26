import { getDescribeTitles, getTestCall, keywordsOf, startsWithKeyword } from './test-calls.mjs';

export const titleKeywordsRule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Test titles that use GIVEN, WHEN and THEN start with one, and each test ends with a THEN.',
    },
    messages: {
      start: 'Start this title with GIVEN, WHEN or THEN, like the describe blocks around it.',
      givenAfterThen:
        "A GIVEN can't come after a THEN: put it before the WHEN that uses it, or in a test of its own.",
      thenAfterThen:
        'Two THENs in a row: join the outcomes with "and", or put the WHEN that leads to the second one between them.',
      thenInDescribe: 'THEN goes in the test title, not in a describe.',
      missingThen: 'A test title needs a THEN: what the reader sees or gets.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const call = getTestCall(node);
        if (!call) {
          return;
        }
        const keywordTitles = getDescribeTitles(node).filter(startsWithKeyword);
        if (!startsWithKeyword(call.title)) {
          if (keywordTitles.length || keywordsOf(call.title).length) {
            context.report({ node: call.titleNode, messageId: 'start' });
          }
          return;
        }
        const report = (messageId) => context.report({ node: call.titleNode, messageId });
        let previous = null;
        const keywords = keywordsOf(call.title);
        for (const keyword of keywords) {
          if (keyword === 'GIVEN' && previous === 'THEN') {
            return report('givenAfterThen');
          }
          if (keyword === 'THEN' && previous === 'THEN') {
            return report('thenAfterThen');
          }
          previous = keyword;
        }
        if (call.kind === 'describe' && keywords.includes('THEN')) {
          report('thenInDescribe');
        } else if (call.kind === 'test' && previous !== 'THEN') {
          report('missingThen');
        }
      },
    };
  },
};
