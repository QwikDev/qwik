import { getDescribeTitles, getTestCall, keywordsOf, startsWithKeyword } from './test-calls.mjs';

const nextState = (state, keyword) => ({
  pastGiven: state.pastGiven || keyword !== 'GIVEN',
  previous: keyword,
});

export const titleKeywordsRule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Test titles that use GIVEN, WHEN and THEN start with one, keep that order along the describe path, and end each test with a THEN.',
    },
    messages: {
      start: 'Start this title with GIVEN, WHEN or THEN, like the describe blocks around it.',
      givenAfterWhen:
        "A GIVEN can't come after a WHEN or a THEN: move the state up into a GIVEN describe, or onto a noun.",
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
        let state = { pastGiven: false, previous: null };
        for (const title of keywordTitles) {
          for (const keyword of keywordsOf(title)) {
            if (keyword !== 'THEN') {
              state = nextState(state, keyword);
            }
          }
        }
        const keywords = keywordsOf(call.title);
        for (const keyword of keywords) {
          if (keyword === 'GIVEN' && state.pastGiven) {
            return report('givenAfterWhen');
          }
          if (keyword === 'THEN' && state.previous === 'THEN') {
            return report('thenAfterThen');
          }
          state = nextState(state, keyword);
        }
        if (call.kind === 'describe' && keywords.includes('THEN')) {
          report('thenInDescribe');
        } else if (call.kind === 'test' && state.previous !== 'THEN') {
          report('missingThen');
        }
      },
    };
  },
};
