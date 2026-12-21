import { getTestCall, startsWithKeyword } from './test-calls.mjs';

const SHARED_WORDS = 3;

const enclosingBlock = (node) => {
  let current = node.parent;
  while (current && current.type !== 'BlockStatement' && current.type !== 'Program') {
    current = current.parent;
  }
  return current;
};

const firstClauseStart = (title) => {
  const [keyword, ...words] = title.split(/\s(?=(?:GIVEN|WHEN|THEN)\b)/)[0].split(/\s+/);
  const start = words.slice(0, SHARED_WORDS);
  if (start.length < SHARED_WORDS || start.some((word) => word.includes('${}'))) {
    return null;
  }
  return `${keyword} ${start.join(' ')}`;
};

export const titleSiblingsRule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Sibling describe blocks and tests that start alike share a parent describe instead.',
    },
    messages: {
      sharedStart:
        'This title starts like a sibling\'s ("{{start}}"): move the shared part into a describe around both, unless the two exclude each other.',
    },
    schema: [],
  },
  create(context) {
    const startsByBlock = new Map();
    return {
      CallExpression(node) {
        const call = getTestCall(node);
        if (!call || !startsWithKeyword(call.title)) {
          return;
        }
        const start = firstClauseStart(call.title);
        if (!start) {
          return;
        }
        const block = enclosingBlock(node);
        const starts = startsByBlock.get(block) ?? new Set();
        startsByBlock.set(block, starts);
        const key = start.toLowerCase();
        if (starts.has(key)) {
          context.report({ node: call.titleNode, messageId: 'sharedStart', data: { start } });
        }
        starts.add(key);
      },
    };
  },
};
