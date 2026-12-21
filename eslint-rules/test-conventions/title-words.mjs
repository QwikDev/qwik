import { getTestCall, startsWithKeyword } from './test-calls.mjs';

const WORDS_TO_AVOID = [
  {
    pattern: /\bshould\b/i,
    instead: 'the present tense: "THEN the panel opens"',
  },
  { pattern: /\b(works?|correctly|properly)\b/i, instead: 'what the reader sees or gets' },
  { pattern: /\b(re)?hydrat\w*/i, instead: 'resume: Qwik resumes, it does not hydrate' },
  { pattern: /\broute checks?\b/i, instead: '`q-route.json`' },
  { pattern: /\b(background|non-blocking) loaders?\b/i, instead: 'streamed `routeLoader$`' },
  { pattern: /\bfull[- ]page (re)?loads?\b/i, instead: 'MPA navigation' },
  { pattern: /\b(client-side|soft) navigations?\b/i, instead: 'SPA navigation' },
];

export const titleWordsRule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Test titles that use GIVEN, WHEN and THEN avoid vague words and the words .agents/glossary/ replaces.',
    },
    messages: {
      avoid: 'Write {{instead}}, not "{{word}}" (see .agents/glossary/).',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const call = getTestCall(node);
        if (!call || !startsWithKeyword(call.title)) {
          return;
        }
        for (const { pattern, instead } of WORDS_TO_AVOID) {
          const match = call.title.match(pattern);
          if (match) {
            context.report({
              node: call.titleNode,
              messageId: 'avoid',
              data: { word: match[0], instead },
            });
          }
        }
      },
    };
  },
};
