const TEST_FUNCTIONS = new Set(['test', 'it', 'describe']);
const UNTITLED_MEMBERS = new Set([
  'step',
  'use',
  'beforeEach',
  'afterEach',
  'beforeAll',
  'afterAll',
  'extend',
  'info',
  'expect',
  'setTimeout',
  'slow',
  'configure',
]);

const calleeNames = (callee) => {
  const names = [];
  let node = callee;
  while (node) {
    if (node.type === 'CallExpression') {
      node = node.callee;
    } else if (node.type === 'TaggedTemplateExpression') {
      node = node.tag;
    } else if (node.type === 'MemberExpression') {
      if (node.computed || node.property.type !== 'Identifier') {
        return null;
      }
      names.unshift(node.property.name);
      node = node.object;
    } else if (node.type === 'Identifier') {
      names.unshift(node.name);
      return names;
    } else {
      return null;
    }
  }
  return null;
};

const titleText = (node) => {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node?.type === 'TemplateLiteral') {
    return node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join('${}');
  }
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    const parts = [titleText(node.left), titleText(node.right)];
    return parts.every((part) => part === null)
      ? null
      : parts.map((part) => part ?? '${}').join('');
  }
  return null;
};

export const getTestCall = (node) => {
  const names = calleeNames(node.callee);
  if (!names || !TEST_FUNCTIONS.has(names[0]) || names.some((name) => UNTITLED_MEMBERS.has(name))) {
    return null;
  }
  const title = titleText(node.arguments[0]);
  if (title === null) {
    return null;
  }
  return {
    kind: names.includes('describe') ? 'describe' : 'test',
    title,
    titleNode: node.arguments[0],
  };
};

export const getDescribeTitles = (node) => {
  const titles = [];
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'CallExpression') {
      const call = getTestCall(current);
      if (call?.kind === 'describe') {
        titles.unshift(call.title);
      }
    }
  }
  return titles;
};

export const startsWithKeyword = (title) => /^(GIVEN|WHEN|THEN)\b/.test(title);

export const keywordsOf = (title) => title.match(/\b(GIVEN|WHEN|THEN)\b/g) ?? [];
