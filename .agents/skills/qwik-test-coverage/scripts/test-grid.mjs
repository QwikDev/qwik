import { readFileSync } from 'node:fs';
import { readTreeLine } from './tree-lines.mjs';

const LISTED_TEST =
  /^\s*(?:\[[^\]]+\] (?:› )?)?(\S+\.(?:unit|spec|e2e|test)\.\w+)(?::\d+:\d+)?( › | > )(.*)$/;
const LOOP = /^for \(const (\w+|\[[\w, ]+\]) of \[(.*)\]\)$/;

const readCases = (loop, names, list) => {
  const fail = (problem) => {
    throw new Error(`${problem} in this loop, so its tests can't join the grid: ${loop}`);
  };
  const cases = [];
  let openCase;
  for (const token of list.match(/(['"`])(?:\\.|(?!\1).)*\1|[[\],]|[^\s[\],]+/g) ?? []) {
    if (token === '[') {
      openCase = [];
    } else if (token === ']') {
      cases.push(openCase);
      openCase = undefined;
    } else if (token !== ',') {
      const isQuoted = /^['"`]/.test(token);
      const isLiteral = isQuoted
        ? !/^`(?:\\.|[^\\])*?\$\{/.test(token)
        : /^(?:-?\d[\w.]*|true|false|null|undefined)$/.test(token);
      if (!isLiteral) {
        fail(`"${token}" is not a literal value`);
      }
      const value = isQuoted ? token.slice(1, -1).replace(/\\(.)/g, '$1') : token;
      if (openCase) {
        openCase.push(value);
      } else {
        cases.push([value]);
      }
    }
  }
  if (openCase || !cases.length || cases.some((values) => values.length !== names.length)) {
    fail(`Not every case has ${names.length} value(s)`);
  }
  return cases;
};

const expandLoops = (path) => {
  const index = path.findIndex((title) => LOOP.test(title));
  if (index < 0) {
    return [path];
  }
  const [, variables, list] = path[index].match(LOOP);
  const names = variables.match(/\w+/g);
  const cases = readCases(path[index], names, list);
  const fill = (title, row) =>
    names.reduce((text, name, i) => text.replaceAll('${' + name + '}', () => row[i]), title);
  return cases.flatMap((row) =>
    expandLoops([
      ...path.slice(0, index),
      ...path.slice(index + 1).map((title) => fill(title, row)),
    ])
  );
};

const readPaths = (input) => {
  const paths = [];
  const open = [];
  for (const line of input.split('\n')) {
    const listed = line.match(LISTED_TEST);
    if (listed) {
      paths.push([listed[1], ...listed[3].split(listed[2])]);
      continue;
    }
    const { kind, title } = readTreeLine(line);
    if (!title || title.startsWith('```') || kind === 'removed') {
      continue;
    }
    if (kind === 'loop' && !LOOP.test(title)) {
      throw new Error(`Write the cases inside this loop, so its tests can join the grid: ${title}`);
    }
    const level = kind === 'other' ? 0 : (line.length - line.trimStart().length) / 2 + 1;
    open.length = Math.min(open.length, level);
    if (kind === 'test') {
      paths.push([...open, title]);
    } else {
      open.push(title);
    }
  }
  return paths.flatMap(expandLoops);
};

const readSteps = (title) => {
  const then = title.search(/(?:^| )THEN /);
  const before = then < 0 ? title : title.slice(0, then);
  const steps = before
    .replace(/(?<=WHEN .*), and (?=the )/g, ' WHEN ')
    .split(/ (?=WHEN )/)
    .filter(Boolean);
  return then < 0 ? steps : [...steps, title.slice(then).trim()];
};

const isGiven = (title) => title.startsWith('GIVEN ');
const isAction = (node) => node.title.startsWith('WHEN ');
const isOutcome = (node) => node.title.startsWith('THEN ');
const isByPerson = (node) =>
  /^WHEN (?:the|a|an) (?:end-user|user|developer|agent)\b/.test(node.title);
const hasActions = (node) => node.children.some(isAction);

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
const withoutKeyword = (title) => title.replace(/^(?:GIVEN|WHEN|THEN) /, '');

const readCell = (moment, action) => {
  const node = action ? moment.children.find((child) => child.title === action) : moment;
  if (!node) {
    return '';
  }
  const outcomes = outcomesOf(node);
  const hidden = action ? countTests(node) - outcomes.length : 0;
  return [
    outcomes.map((child) => withoutKeyword(child.title)).join('; '),
    hidden ? `(+${hidden})` : '',
  ]
    .filter(Boolean)
    .join(' ');
};

const UNNAMED_MOMENT = 'at a moment the tests do not name';

const columnsOf = (node) => {
  const moments = node.children.filter(
    (child) => hasActions(child) || (isByPerson(node) && isAction(child) && !isByPerson(child))
  );
  const others = node.children.filter((child) => !moments.includes(child));
  return isByPerson(node) && others.some(isAction)
    ? [...moments, { title: UNNAMED_MOMENT, children: others }]
    : moments;
};

const formatGrid = (file, node, isInOuterGrid) => {
  const moments = columnsOf(node);
  const actions = [
    ...new Set(moments.flatMap((moment) => moment.children.filter(isAction).map((c) => c.title))),
  ];
  const startsGrid = isByPerson(node) && !isInOuterGrid;
  if (startsGrid && !actions.some((title) => title === node.title || title.endsWith(' again'))) {
    actions.push(`${node.title} again`);
  }
  const columns = new Map();
  for (const moment of moments) {
    const cells = ['', ...actions].map((action) => readCell(moment, action));
    const key = cells.join('\n');
    columns.set(key, { cells, titles: [...(columns.get(key)?.titles ?? []), moment.title] });
  }
  const grid = [...columns.values()];
  const shared = actions.filter(
    (_, row) => grid.filter(({ cells }) => cells[row + 1]).length > 1
  ).length;
  const comparesSituations = moments.some(({ title }) => isGiven(title));
  const isWorthPrinting = comparesSituations ? shared * 2 >= actions.length : shared || startsGrid;
  if (!grid.length || !isWorthPrinting) {
    return [];
  }
  const emptyCells = grid.map(({ titles }) =>
    grid.length > 1 && titles.includes(UNNAMED_MOMENT) ? '' : 'no test'
  );
  const rows = [
    ['', ...grid.map(({ titles }) => titles.map((t) => escape(withoutKeyword(t))).join('<br>'))],
    ['', ...grid].map(() => '---'),
    ...['nothing else', ...actions.map(withoutKeyword)]
      .map((action, row) => [action, ...grid.map(({ cells }, i) => cells[row] || emptyCells[i])])
      .filter((_, row) => row || grid.some(({ cells }) => cells[0]))
      .map((cells) => cells.map(escape)),
  ];
  const table = rows.map((cells) => `| ${cells.join(' | ')} |\n`).join('');
  return [`\`${file}\`${node.title === file ? '' : ` › ${node.title}`}\n\n${table}`];
};

const formatGrids = (file, node, isInOuterGrid = false) => {
  const grid = formatGrid(file, node, isInOuterGrid);
  return [
    ...grid,
    ...node.children.flatMap((child) =>
      formatGrids(file, child, isInOuterGrid || (grid.length > 0 && isAction(child)))
    ),
  ];
};

const firstActionsOf = (node) =>
  node.children.flatMap((child) => (isByPerson(child) ? [child] : firstActionsOf(child)));
const isFollowed = (node) =>
  / then |; WHEN /.test(node.title) ||
  node.children.some((child) => isAction(child) || isFollowed(child));

const formatGaps = (file) => {
  const states = startingStates.get(file.title);
  const firstActions = firstActionsOf(file);
  const followed = firstActions.filter(isFollowed).map((node) => node.title);
  const lastActions = firstActions.filter((node) => !followed.includes(node.title));
  const gaps = [
    states.size === 1 && `Only one starting state: ${[...states]}`,
    lastActions.length &&
      `No test acts after: ${[...new Set(lastActions.map((node) => withoutKeyword(node.title)))].join('; ')}`,
  ].filter(Boolean);
  return gaps.length ? [`\`${file.title}\`\n\n${gaps.map((gap) => `- ${gap}\n`).join('')}`] : [];
};

const startingStates = new Map();
const root = { title: '', children: [] };
for (const path of readPaths(readFileSync(process.argv[2] ?? 0, 'utf8'))) {
  const steps = path.flatMap(readSteps);
  const firstAction = steps.findIndex((title) => title.startsWith('WHEN '));
  const state = steps.slice(0, firstAction).filter(isGiven).map(withoutKeyword).join(', ');
  const states = startingStates.get(path[0]) ?? new Set();
  startingStates.set(path[0], state ? states.add(state) : states);
  const [branch] = moveNestedGivensLast(steps).reduceRight(
    (children, title) => [{ title, children }],
    []
  );
  addChild(root, branch);
}
nestLongerActions(root);
process.stdout.write(
  root.children
    .flatMap((file) => [...formatGrids(file.title, file), ...formatGaps(file)])
    .join('\n')
);
