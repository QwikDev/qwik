import { getTestCall } from './test-calls.mjs';

export const testTags = {
  '@cross-browser': 'Its outcome can depend on the browser engine or the OS.',
};

const staticText = (node) => {
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) {
    return node.quasis[0].value.cooked;
  }
  return node?.type === 'Literal' && typeof node.value === 'string' ? node.value : null;
};

const isTagProperty = ({ type, key, computed }) =>
  type === 'Property' &&
  (computed || key.type !== 'Identifier' ? staticText(key) : key.name) === 'tag';

const readTags = (value) =>
  (value.type === 'ArrayExpression' ? value.elements : [value])
    .map((node) => ({ node, tag: staticText(node) }))
    .filter(({ tag }) => tag !== null);

const TITLE_TAG = /(?<!\S)@[\w-]+(?![\w./-]|\$\{)/g;

export const testTagsRule = {
  meta: {
    type: 'problem',
    docs: { description: 'E2e tests use only the tags listed in tags.mjs.' },
    messages: {
      unknownTag:
        'Unknown tag "{{tag}}": use one listed in eslint-rules/test-conventions/tags.mjs, or add it there with what it means.',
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
        const options = node.arguments[1];
        const optionTags =
          options?.type === 'ObjectExpression'
            ? options.properties.filter(isTagProperty).flatMap(({ value }) => readTags(value))
            : [];
        const titleTags = (call.title.match(TITLE_TAG) ?? []).map((tag) => ({
          node: call.titleNode,
          tag,
        }));
        for (const { node: tagNode, tag } of [...titleTags, ...optionTags]) {
          if (!Object.hasOwn(testTags, tag)) {
            context.report({ node: tagNode, messageId: 'unknownTag', data: { tag } });
          }
        }
      },
    };
  },
};
