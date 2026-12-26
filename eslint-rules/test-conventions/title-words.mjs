import { getTestCall, startsWithKeyword } from './test-calls.mjs';

export const WORDS_TO_AVOID = [
  {
    pattern: /\bshould\b/i,
    instead: 'the present tense: "THEN the panel opens"',
  },
  { pattern: /\b(works?|correctly|properly)\b/i, instead: 'what the reader sees or gets' },
  {
    pattern: /\b(re)?hydrat\w*/i,
    instead: 'resume: Qwik resumes, it does not hydrate',
    glossaryTerm: 'resume',
    unless: /\bReact\b/,
  },
  { pattern: /\broute checks?\b/i, instead: '`q-route.json`', glossaryTerm: '`q-route.json`' },
  {
    pattern: /\b(background|non-blocking) loaders?\b/i,
    instead: 'streamed `routeLoader$`',
    glossaryTerm: 'streamed `routeLoader$`',
  },
  {
    pattern: /\b(client-side|soft) navigations?\b/i,
    instead: 'SPA navigation',
    glossaryTerm: 'SPA navigation',
  },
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
        for (const { pattern, instead, unless } of WORDS_TO_AVOID) {
          const match = call.title.match(pattern);
          if (match && !unless?.test(call.title)) {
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
