import { getTestCall } from './test-calls.mjs';

export const testTags = {
  '@cross-browser': 'Its outcome can depend on the browser engine or the OS.',
  '@navigation': 'SPA and MPA navigations: <Link> clicks, nav(), redirects, rewrites.',
  '@history': "The browser's Back and Forward buttons.",
  '@forms': '<Form> submits and routeAction$.',
  '@loading': 'What shows while a route, a routeLoader$ or an action loads.',
  '@errors': 'Error statuses, error routes and <Catch> fallbacks.',
  '@network': 'Slow requests, failed requests, requests that get no answer, going offline.',
  '@a11y': 'Roles, accessible names, focus and announcements.',
  '@keyboard': 'Using the page from the keyboard: Tab, Enter, Escape, arrows.',
  '@messages': 'Error and warning messages for developers.',
  '@dev-server': 'The Vite dev server and HMR.',
  '@build': 'Build output: bundles, chunks, SSG files and their sizes.',
  '@ssr': 'Server rendering and HTML streaming.',
  '@serialization': 'State written into the HTML and read back when Qwik resumes.',
};

const tagValues = (node) => {
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return [node];
  }
  if (node.type === 'ArrayExpression') {
    return node.elements.filter(
      (element) => element?.type === 'Literal' && typeof element.value === 'string'
    );
  }
  return [];
};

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
        const options = node.arguments[1];
        if (!getTestCall(node) || options?.type !== 'ObjectExpression') {
          return;
        }
        for (const property of options.properties) {
          if (property.type !== 'Property' || property.key.name !== 'tag') {
            continue;
          }
          for (const tag of tagValues(property.value)) {
            if (!Object.hasOwn(testTags, tag.value)) {
              context.report({ node: tag, messageId: 'unknownTag', data: { tag: tag.value } });
            }
          }
        }
      },
    };
  },
};
