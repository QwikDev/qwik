import { readFileSync } from 'node:fs';

const LISTED_TEST =
  /^\s*(?:\[[^\]]+\] (?:› )?)?(\S+\.(?:unit|spec|e2e)\.\w+)(?::\d+:\d+)?( › | > )(.*)$/;
const VARIANTS = /<((?:[^<>`]|`[^`]*`)*? \| (?:[^<>`]|`[^`]*`)*)>/g;

const readPaths = (input) => {
  const paths = [];
  const open = [];
  for (const line of input.split('\n')) {
    const listed = line.match(LISTED_TEST);
    if (listed) {
      paths.push([listed[1], ...listed[3].split(listed[2])]);
      continue;
    }
    const text = line.trim();
    if (!text || text.startsWith('```') || text.startsWith('-')) {
      continue;
    }
    const block = text.match(/^describe\((['"`])(.*)\1\)/);
    const planned = text.match(/^([✓✅+~])[⚠❌]? (.*)$/);
    const level = block || planned ? (line.length - line.trimStart().length) / 2 + 1 : 0;
    open.length = Math.min(open.length, level);
    if (planned) {
      paths.push([...open, planned[1] === '~' ? planned[2].split(' -> ').pop() : planned[2]]);
    } else {
      open.push(block ? block[2] : text);
    }
  }
  return paths;
};

const readVariants = (title) => {
  const [, count, text] = title.match(/^(?:×(\d+) )?(.*)$/);
  const groups = [...text.matchAll(VARIANTS)].map((match) => match[1].split(' | '));
  if (!count || !groups.length) {
    return [text];
  }
  const varyTogether = groups.every((options) => options.length === Number(count));
  return Array.from({ length: Number(count) }, (_, index) => {
    let rest = index;
    return text.replace(VARIANTS, (_, group) => {
      const options = group.split(' | ');
      const option = options[(varyTogether ? index : rest) % options.length];
      rest = Math.floor(rest / options.length);
      return option;
    });
  });
};

const readSteps = (title) => {
  const then = title.search(/(?:^| )THEN /);
  const before = then < 0 ? title : title.slice(0, then);
  const steps = before
    .replaceAll(', and the user ', ' WHEN the user ')
    .split(/ (?=WHEN )/)
    .filter(Boolean);
  return then < 0 ? steps : [...steps, title.slice(then).trim()];
};

const isGiven = (title) => title.startsWith('GIVEN ');
const isAction = (node) => node.title.startsWith('WHEN ');
const isOutcome = (node) => node.title.startsWith('THEN ');

const moveNestedGivensLast = (steps) => {
  const outer = steps.findIndex(isGiven);
  const nested = steps.filter((title, index) => index > outer && isGiven(title));
  const others = steps.filter((title) => !nested.includes(title));
  return [...others.slice(0, -1), ...nested, ...others.slice(-1)];
};

const addChild = (parent, node) => {
  const known = parent.children.find((child) => child.title === node.title);
  if (known) {
    node.children.forEach((child) => addChild(known, child));
  } else {
    parent.children.push(node);
  }
};

const withSubject = (step) =>
  step.replace(/^(?=to `)/, 'navigates ').replace(/^(?!its )(?=\w+s )/, 'the user ');

const nestLongerActions = (node) => {
  for (const child of [...node.children]) {
    const start = node.children.find(
      (other) => isAction(other) && child.title.startsWith(`${other.title}, `)
    );
    if (start) {
      node.children = node.children.filter((other) => other !== child);
      const rest = child.title.slice(start.title.length + 2).replace(/^(?:and|then) /, '');
      addChild(start, { ...child, title: `WHEN ${withSubject(rest)}` });
    }
  }
  node.children.forEach(nestLongerActions);
};

const outcomesOf = (node) =>
  node.children.flatMap((child) => {
    if (isGiven(child.title)) {
      return outcomesOf(child);
    }
    return isOutcome(child) ? [child] : [];
  });
const countTests = (node) =>
  node.children.length ? node.children.reduce((sum, child) => sum + countTests(child), 0) : 1;
const escape = (text) => text.replaceAll('|', '\\|');
const withoutKeyword = (title) => title.replace(/^(?:WHEN|THEN) /, '');

const readCell = (moment, action) => {
  const node = action ? moment.children.find((child) => child.title === action) : moment;
  if (!node) {
    return '';
  }
  const outcomes = outcomesOf(node);
  const hidden = action ? countTests(node) - outcomes.length : 0;
  return [
    outcomes.map((child) => withoutKeyword(child.title).replace(/; WHEN .*$/, ' …')).join('; '),
    hidden ? `(+${hidden})` : '',
  ]
    .filter(Boolean)
    .join(' ');
};

const formatGrid = (file, node) => {
  const moments = node.children.filter((child) => isAction(child) && child.children.some(isAction));
  const actions = [
    ...new Set(moments.flatMap((moment) => moment.children.filter(isAction).map((c) => c.title))),
  ];
  const columns = new Map();
  for (const moment of moments) {
    const cells = ['', ...actions].map((action) => readCell(moment, action));
    const key = cells.join('\n');
    columns.set(key, { cells, titles: [...(columns.get(key)?.titles ?? []), moment.title] });
  }
  const grid = [...columns.values()];
  if (!actions.some((_, row) => grid.filter(({ cells }) => cells[row + 1]).length > 1)) {
    return [];
  }
  const rows = [
    ['', ...grid.map(({ titles }) => titles.map((t) => escape(withoutKeyword(t))).join('<br>'))],
    ['', ...grid].map(() => '---'),
    ...['nothing else', ...actions.map(withoutKeyword)]
      .map((action, row) => [action, ...grid.map(({ cells }) => cells[row])].map(escape))
      .filter(([, ...cells]) => cells.some(Boolean)),
  ];
  const table = rows.map((cells) => `| ${cells.join(' | ')} |\n`).join('');
  return [`\`${file}\` › ${node.title}\n\n${table}`];
};

const formatGrids = (file, node) => [
  ...formatGrid(file, node),
  ...node.children.flatMap((child) => formatGrids(file, child)),
];

const root = { title: '', children: [] };
for (const path of readPaths(readFileSync(process.argv[2] ?? 0, 'utf8'))) {
  const variants = path.reduce(
    (heads, title) =>
      heads.flatMap((head) =>
        readVariants(title).map((variant) => [...head, ...readSteps(variant)])
      ),
    [[]]
  );
  for (const steps of variants) {
    const [branch] = moveNestedGivensLast(steps).reduceRight(
      (children, title) => [{ title, children }],
      []
    );
    addChild(root, branch);
  }
}
nestLongerActions(root);
process.stdout.write(root.children.flatMap((file) => formatGrids(file.title, file)).join('\n'));
