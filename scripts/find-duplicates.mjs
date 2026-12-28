// `oxc-parser` tells where each function and test starts and ends, so that we can compare them.
// Regular expressions can't do that reliably.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

const SETTING = 'qwik.findDuplicates';
const CACHE_DIR = 'node_modules/.cache/find-duplicates';
const CACHE_FILE = `${CACHE_DIR}/index`;

const CODE = /\.[mc]?[jt]sx?$/;
const PROSE = /\.mdx?$/;
const GUIDANCE = /^(\.agents|\.github)\/.*\.md$|^[A-Z]+\.md$/;
const IGNORED =
  /(^|\/)(\.changeset|__snapshots__|corpus|dist|fixtures?|match_all|snapshots?|starters|vendor)\/|\.d\.ts$|\.api\.md$|CHANGELOG\.md$|^packages\/(qwik-dom\/lib|docs\/src\/(repl\/bundler\/bundled|routes\/(api|demo|playground)))\//;

const MIN_BLOCK_TOKENS = 25;
const MIN_RULE_WORDS = 5;
const MIN_COPIED_TOKENS = 40;
const MIN_COPIED_RULE_WORDS = 10;
const MIN_COPIED_DOCS_WORDS = 25;
const MIN_TOUCHED = 0.6;
const SIMILAR_FUNCTION = 0.7;
const SIMILAR_NAMESAKE = 0.4;
const MAX_NAMESAKES = 2;
const MAX_SIZE_RATIO = 4;
const SIMILAR_RULE = 0.36;
const MIN_DISTINCT_TOKENS = 0.25;
const MAX_SAME_WINDOWS = 10;
const MAX_CHANGED_FILES = 300;
const MAX_SHOWN = 20;

const CODE_TOKEN =
  /\n|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|=>|[!=]==?|&&|\|\||\?\?|\?\.|\.{3}|\d[\w.]*|[\p{L}\p{N}$_]+|[^\s\w]/gu;
const TEST_CALL = /^(test|it)(?![\w$]|\s*\.\s*(describe|step)\b)/;
const PROSE_TOKEN = /\n|[\p{L}\p{N}$_.@/-]+/gu;
const SHARED_WORDS = new Set(
  'if else for while do return switch case break continue throw try catch finally new await async yield typeof instanceof in of delete void null undefined true false this super class extends function const let var push map filter some every find join split length get set has slice'.split(
    ' '
  )
);
const STOP_WORDS = new Set(
  'the a an of to in on and or it is are for with that this as at by be its when not do no if from one each'.split(
    ' '
  )
);

const GIT_CONFIG = ['-c', 'core.quotePath=false', '-c', 'diff.suppressBlankEmpty=false'];
const git = (args, input) =>
  execFileSync('git', [...GIT_CONFIG, ...args], {
    input,
    maxBuffer: 2 ** 30,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
const gitLines = (...args) => git(args).toString().split('\n').filter(Boolean);

const hash = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0 || 1;
};

const isReadable = (file) => (CODE.test(file) || PROSE.test(file)) && !IGNORED.test(file);

function stagedChanges() {
  const changes = new Map();
  const before = [];
  const diff = gitLines(
    ...'diff --cached --raw --patch --unified=1 --no-abbrev --find-renames --no-color --no-ext-diff'.split(
      ' '
    ),
    '--src-prefix=a/',
    '--dst-prefix=b/'
  );
  let lines = new Set();
  for (let i = 0; i < diff.length; i++) {
    const [, sha, newSha, file] = diff[i].match(/^:\d+ \d+ (\w+) (\w+) \w+\t([^\t]+)/) ?? [];
    if (file && isReadable(file) && sha !== newSha && !/^0+$/.test(sha)) {
      before.push({ file, sha });
    }
    if (diff[i].startsWith('+++ ')) {
      lines = new Set();
      const name = diff[i].slice('+++ b/'.length).replace(/\t$/, '');
      if (isReadable(name)) {
        changes.set(name, lines);
      }
    }
    let line = Number(diff[i].match(/^@@ -\S+ \+(\d+)/)?.[1]);
    while (line >= 0 && /^[ +\-\\]/.test(diff[i + 1] ?? '')) {
      i++;
      if (diff[i][0] === '+') {
        lines.add(line);
      }
      line += /^[ +]/.test(diff[i]) ? 1 : 0;
    }
  }
  return { changes, before };
}

function trackedFiles() {
  const files = [];
  for (const entry of gitLines('ls-files', '--stage')) {
    const [, mode, sha, file] = entry.match(/^(\d+) (\w+) \d\t(.*)$/);
    if (mode.startsWith('100') && isReadable(file)) {
      files.push({ file, sha });
    }
  }
  return files;
}

function filesOnDisk() {
  const files = new Map(trackedFiles().map((entry) => [entry.file, entry]));
  for (const file of gitLines(
    'ls-files',
    '--modified',
    '--deleted',
    '--others',
    '--exclude-standard'
  )) {
    files.delete(file);
    if (isReadable(file) && existsSync(file)) {
      const text = readFileSync(file, 'utf8');
      files.set(file, { file, text, sha: createHash('sha1').update(text).digest('hex') });
    }
  }
  return [...files.values()];
}

function tokenize(text, pattern) {
  const tokens = { texts: [], starts: [], lines: [] };
  let line = 1;
  for (const { 0: token, index } of text.matchAll(pattern)) {
    if (token === '\n') {
      line++;
    } else {
      tokens.texts.push(token);
      tokens.starts.push(index);
      tokens.lines.push(line);
    }
  }
  return tokens;
}

const firstTokenFrom = (starts, position) => {
  let low = 0;
  let high = starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (starts[middle] < position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

const isFunction = (node) => /^(Arrow)?Function/.test(node?.type ?? '');
const isOptimizerCall = (node) =>
  node?.type === 'CallExpression' &&
  node.callee.name?.endsWith('$') &&
  isFunction(node.arguments[0]);

const wordsIn = (text) =>
  text
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .match(/\p{L}{3,}/gu) ?? [];

const shapeOf = (token) => {
  if (SHARED_WORDS.has(token) || /^[^\p{L}\p{N}$_'"]/u.test(token)) {
    return token;
  }
  return /^['"]/.test(token) ? 'string' : /^\d/.test(token) ? 'number' : 'name';
};

function readCode({ parseSync, Visitor }, file, sha, text) {
  const { program, comments } = parseSync(file, text);
  const imports = program.body.filter(({ type }) => type === 'ImportDeclaration');
  let code = '';
  for (const { start, end } of [...comments, ...imports].sort((a, b) => a.start - b.start)) {
    if (start >= code.length) {
      code += text.slice(code.length, start) + text.slice(start, end).replace(/[^\n]/g, ' ');
    }
  }
  code += text.slice(code.length);
  const tokens = tokenize(code, CODE_TOKEN);
  const blocks = [];
  const tests = [];
  const values = new Map();
  const lists = [];
  const listOf = ({ callee }) => {
    const each = callee.callee ?? callee.tag;
    if (/^(each|for)$/.test(each?.property?.name)) {
      return callee.arguments?.[0] ?? callee.quasi;
    }
    return callee.property?.name === 'forEach' ? callee.object : undefined;
  };
  const textsIn = ({ start, end }) =>
    tokens.texts.slice(firstTokenFrom(tokens.starts, start), firstTokenFrom(tokens.starts, end));
  const addBlock = (kind, name, node, body = node, inputs = []) => {
    if (tests.at(-1)?.end > node.start) {
      return;
    }
    if (kind === 'test') {
      tests.push(node);
    }
    const own = textsIn(body);
    if (own.length < MIN_BLOCK_TOKENS) {
      return;
    }
    const block = {
      kind,
      name,
      from: tokens.lines[firstTokenFrom(tokens.starts, node.start)],
      to: tokens.lines[firstTokenFrom(tokens.starts, body.end) - 1],
      size: own.length,
      id: hash([...inputs, ...own].join(' ')),
      words: [],
      shapes: [],
    };
    if (kind !== 'test') {
      const shape = own.map(shapeOf);
      const shapes = shape.slice(5).map((_, i) => hash(shape.slice(i, i + 6).join(' ')));
      block.shapes = [...new Set(shapes)];
      block.words = [...new Set(wordsIn(`${name} ${own.join(' ')}`).map(hash))];
    }
    blocks.push(block);
  };
  new Visitor({
    FunctionDeclaration(node) {
      addBlock('function', node.id?.name ?? 'default', node);
    },
    VariableDeclarator(node) {
      if (node.id.type === 'Identifier') {
        values.set(node.id.name, node.init);
      }
      if (isFunction(node.init) || isOptimizerCall(node.init)) {
        addBlock('function', node.id.name ?? '', node.init);
      }
    },
    ExportDefaultDeclaration(node) {
      if (isOptimizerCall(node.declaration)) {
        addBlock('function', 'default', node.declaration);
      }
    },
    MethodDefinition(node) {
      addBlock('method', node.key.name ?? '', node.value);
    },
    ForOfStatement(node) {
      lists.push(node.right);
    },
    'ForOfStatement:exit'() {
      lists.pop();
    },
    CallExpression(node) {
      const { callee } = node;
      const list = listOf(node);
      if (list) {
        lists.push(list);
      }
      const [title, ...others] = node.arguments;
      const body = others.find(isFunction);
      if (body && TEST_CALL.test(text.slice(callee.start, callee.end))) {
        const name = text.slice(title.start, title.end).replace(/^(['"`])(.*)\1$/s, '$2');
        const inputs = lists.flatMap((list) => textsIn(values.get(list.name) ?? list));
        addBlock('test', name.replace(/\s+/g, ' '), node, body, inputs);
      }
    },
    'CallExpression:exit'(node) {
      if (listOf(node)) {
        lists.pop();
      }
    },
  }).visit(program);

  const outsideTests = { texts: [], lines: [] };
  let nextTest = 0;
  tokens.starts.forEach((start, i) => {
    if (start >= tests[nextTest]?.end) {
      nextTest++;
      outsideTests.texts.push(`${sha} ${start}`);
      outsideTests.lines.push(tokens.lines[i]);
    }
    if (!(start >= tests[nextTest]?.start)) {
      outsideTests.texts.push(tokens.texts[i]);
      outsideTests.lines.push(tokens.lines[i]);
    }
  });
  return { blocks, tokens: outsideTests };
}

function readRules(text) {
  const rules = [];
  let rule;
  const frontmatter = text.match(/^---\n[\s\S]*?\n---\n/)?.[0] ?? '';
  const firstLine = frontmatter.split('\n').length;
  let isFenced = false;
  text.split('\n').forEach((line, i) => {
    isFenced = /^\s*```/.test(line) ? !isFenced : isFenced;
    if (i + 1 < firstLine || isFenced || !line.trim() || /^(#|\s*```|\||---)/.test(line)) {
      rule = undefined;
      return;
    }
    if (!rule || /^\s*([-*]|\d+\.) /.test(line)) {
      rule = { from: i + 1, to: i + 1, text: '' };
      rules.push(rule);
    }
    rule.text += ` ${line.trim()}`;
    rule.to = i + 1;
  });
  return rules
    .map(({ from, to, text }) => {
      const words = (text.toLowerCase().match(/[\p{L}\p{N}$_]+/gu) ?? [])
        .filter((word) => !STOP_WORDS.has(word))
        .map((word) => hash(word.replace(/(ing|ed|es|s)$/, '')));
      const name = text.trim().replace(/^([-*]|\d+\.) /, '');
      return {
        kind: 'rule',
        name,
        from,
        to,
        size: words.length,
        id: hash(name),
        words: [...new Set(words)],
        shapes: [],
      };
    })
    .filter(({ size }) => size >= MIN_RULE_WORDS);
}

function readProse(file, text) {
  const { texts, lines } = tokenize(text, PROSE_TOKEN);
  const words = texts.map((word) => word.toLowerCase().replace(/\.+$/, ''));
  return { blocks: GUIDANCE.test(file) ? readRules(text) : [], tokens: { texts: words, lines } };
}

function toRecord({ blocks, tokens }) {
  const ints = [];
  const add = (list) => {
    const at = ints.length;
    for (const int of list) {
      ints.push(int);
    }
    return at;
  };
  const packed = blocks.map(({ kind, name, from, to, size, id, words, shapes }) => [
    kind,
    name,
    from,
    to,
    size,
    id,
    add(words),
    words.length,
    add(shapes),
    shapes.length,
  ]);
  const tokensAt = add(tokens.texts.map(hash));
  add(tokens.lines);
  return { blocks: packed, tokensAt, tokens: tokens.lines.length, ints: Uint32Array.from(ints) };
}

const recordKey = ({ file, sha }) =>
  `${sha}${file.slice(file.lastIndexOf('.'))}${GUIDANCE.test(file) ? ' rules' : ''}`;
const readVersion = () =>
  createHash('sha1')
    .update(readFileSync(import.meta.filename))
    .update(readFileSync(new URL(import.meta.resolve('oxc-parser/package.json'))))
    .digest('hex');

const alignToInt = (offset) => Math.ceil(offset / 4) * 4;

function loadCache(version) {
  try {
    const bytes = readFileSync(CACHE_FILE);
    const headerEnd = 4 + bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.toString('utf8', 4, headerEnd));
    if (header.version !== version) {
      return new Map();
    }
    const dataStart = bytes.byteOffset + alignToInt(headerEnd);
    const data = new Uint32Array(bytes.buffer.slice(dataStart), 0, header.length);
    return new Map(
      header.records.map(([key, start, length, record]) => [
        key,
        { ...record, ints: data.subarray(start, start + length) },
      ])
    );
  } catch {
    return new Map();
  }
}

function saveCache(version, records) {
  let length = 0;
  const packed = [...records].map(([key, { ints, ...record }]) => {
    length += ints.length;
    return [key, length - ints.length, ints.length, record];
  });
  const header = Buffer.from(JSON.stringify({ version, length, records: packed }));
  const dataStart = alignToInt(4 + header.length);
  const bytes = new Uint8Array(dataStart + length * 4);
  new DataView(bytes.buffer).setUint32(0, header.length, true);
  bytes.set(header, 4);
  const data = new Uint32Array(bytes.buffer, dataStart, length);
  [...records.values()].forEach(({ ints }, i) => data.set(ints, packed[i][1]));
  const temporary = `${CACHE_FILE}-${process.pid}`;
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(temporary, bytes);
    renameSync(temporary, CACHE_FILE);
  } catch (error) {
    console.error(`Could not save what the duplicate check read: ${error.message}`);
    if (existsSync(temporary)) {
      rmSync(temporary);
    }
  }
}

function addTexts(entries) {
  const fromGit = entries.filter((entry) => entry.text === undefined);
  const output = git(['cat-file', '--batch'], fromGit.map(({ sha }) => sha).join('\n'));
  let at = 0;
  for (const entry of fromGit) {
    const start = output.indexOf('\n', at) + 1;
    const size = Number(output.toString('utf8', at, start).split(' ')[2]);
    entry.text = output.toString('utf8', start, start + size);
    at = start + size + 1;
  }
}

async function readRecords(files, before) {
  const version = readVersion();
  const cached = loadCache(version);
  const missing = [...files, ...before].filter((entry) => !cached.has(recordKey(entry)));
  const parser = missing.length ? await import('oxc-parser') : undefined;
  if (missing.length) {
    addTexts(missing);
  }
  for (const { file, sha, text, ...entry } of missing) {
    let read = { blocks: [], tokens: { texts: [], lines: [] } };
    try {
      read = CODE.test(file) ? readCode(parser, file, sha, text) : readProse(file, text);
    } catch (error) {
      console.error(`Could not look for duplicates in ${file}: ${error.message}`);
    }
    cached.set(recordKey({ file, sha, ...entry }), toRecord(read));
  }
  if (missing.length) {
    const keys = [...files, ...before].map(recordKey);
    saveCache(version, new Map(keys.map((key) => [key, cached.get(key)])));
  }
  const withRecord = (entry) => ({ ...entry, record: cached.get(recordKey(entry)) });
  return [files.map(withRecord), before.map(withRecord)];
}

const blocksOf = ({ file, record }) =>
  record.blocks.map(([kind, name, from, to, size, id, wordsAt, words, shapesAt, shapes]) => ({
    file,
    kind,
    name,
    from,
    to,
    size,
    id,
    words: record.ints.subarray(wordsAt, wordsAt + words),
    shapes: record.ints.subarray(shapesAt, shapesAt + shapes),
  }));

const countBy = (list, keyOf) => {
  const counts = new Map();
  for (const item of list) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

const isSamePlace = (a, b) => a.file === b.file && a.from <= b.to && b.from <= a.to;

function createScorer(blocks) {
  const total = blocks.reduce((sum, { words, shapes }) => sum + words.length + shapes.length, 1);
  const size = 2 ** Math.ceil(Math.log2(total * 1.5));
  const hashes = new Uint32Array(size);
  const counts = new Uint32Array(size);
  const toSlots = (list) =>
    list.map((int) => {
      let slot = int & (size - 1);
      while (hashes[slot] !== 0 && hashes[slot] !== int) {
        slot = (slot + 1) & (size - 1);
      }
      hashes[slot] = int;
      counts[slot]++;
      return slot;
    });
  const slots = new Map(
    blocks.map((block) => [block, [toSlots(block.words), toSlots(block.shapes)]])
  );
  const weights = new Float64Array(size);
  counts.forEach((count, slot) => {
    if (count) {
      weights[slot] = Math.log(1 + blocks.length / count) ** 2;
    }
  });
  const isIn = new Uint8Array(size);
  const sharedWeight = (list) => {
    let sum = 0;
    for (let i = 0; i < list.length; i++) {
      if (isIn[list[i]]) {
        sum += weights[list[i]];
      }
    }
    return sum;
  };
  const norms = new Map(
    blocks.map((block) => {
      const weightOf = (list) => list.reduce((sum, slot) => sum + weights[slot], 0);
      return [block, slots.get(block).map((list) => Math.sqrt(weightOf(list)) || 1)];
    })
  );

  return (block, others) => {
    const setIsIn = (value) =>
      slots.get(block).forEach((list) => list.forEach((slot) => (isIn[slot] = value)));
    setIsIn(1);
    const scores = others.map((other) => {
      const [words, shapes] = slots
        .get(other)
        .map((list, i) => sharedWeight(list) / (norms.get(block)[i] * norms.get(other)[i]));
      return Math.max((words + shapes) / 2, words * 0.9, shapes * 0.9);
    });
    setIsIn(0);
    return scores;
  };
}

function findSimilarBlocks(files, before, isTouched) {
  const all = files.flatMap(blocksOf);
  const order = new Map(all.map((block, i) => [block, i]));
  const wasThere = countBy(before.flatMap(blocksOf), ({ id }) => id);
  const isThere = countBy(
    all.filter(({ file }) => isTouched(file)),
    ({ id }) => id
  );
  const changed = all.filter((block) => {
    let touched = 0;
    for (let line = block.from; line <= block.to; line++) {
      touched += isTouched(block.file, line) ? 1 : 0;
    }
    const isNew = isThere.get(block.id) > (wasThere.get(block.id) ?? 0);
    return isNew && touched >= (block.to - block.from + 1) * MIN_TOUCHED;
  });
  const isChanged = new Set(changed);
  const isOriginal = (block, other) =>
    !isSamePlace(block, other) && !(isChanged.has(other) && order.get(other) > order.get(block));

  const matches = [];
  for (const block of changed) {
    const original =
      /^(test|rule)$/.test(block.kind) &&
      all.find((other) => other.id === block.id && isOriginal(block, other));
    if (original) {
      matches.push({ copy: block, original });
    }
  }

  for (const kinds of [['function', 'method'], ['rule']]) {
    const isKind = ({ kind }) => kinds.includes(kind);
    const mine = changed.filter(isKind);
    if (!mine.length) {
      continue;
    }
    const blocks = all.filter(isKind);
    const scoreAll = createScorer(blocks);
    for (const block of mine) {
      if (matches.some(({ copy }) => isSamePlace(copy, block))) {
        continue;
      }
      const isRule = block.kind === 'rule';
      const others = blocks.filter(
        (other) =>
          isOriginal(block, other) &&
          Math.max(block.size, other.size) <= Math.min(block.size, other.size) * MAX_SIZE_RATIO &&
          !(isRule && other.file === block.file)
      );
      const isNamesake = ({ kind, name }) =>
        kind === 'function' && name === block.name && name !== 'default';
      const isRareName = others.filter(isNamesake).length <= MAX_NAMESAKES;
      const limitFor = (other) => {
        if (isRule) {
          return SIMILAR_RULE;
        }
        return isRareName && isNamesake(other) ? SIMILAR_NAMESAKE : SIMILAR_FUNCTION;
      };
      const best = scoreAll(block, others)
        .map((score, i) => ({ score, original: others[i] }))
        .filter(({ score, original }) => score >= limitFor(original))
        .reduce((a, b) => (a && a.score >= b.score ? a : b), undefined);
      if (best) {
        matches.push({ copy: block, original: best.original, isHint: isRule });
      }
    }
  }
  return matches;
}

const windowSizeOf = (file) => {
  if (CODE.test(file)) {
    return MIN_COPIED_TOKENS;
  }
  return GUIDANCE.test(file) ? MIN_COPIED_RULE_WORDS : MIN_COPIED_DOCS_WORDS;
};

function eachWindow({ file, record: { ints, tokensAt, tokens } }, visit) {
  const size = windowSizeOf(file);
  const prime = 0x01000193;
  let leaving = 1;
  for (let i = 1; i < size; i++) {
    leaving = Math.imul(leaving, prime);
  }
  let rolling = 0;
  for (let i = 0; i < tokens; i++) {
    if (i >= size) {
      rolling = (rolling - Math.imul(ints[tokensAt + i - size], leaving)) | 0;
    }
    rolling = (Math.imul(rolling, prime) + ints[tokensAt + i]) | 0;
    if (i >= size - 1) {
      visit(rolling, i - size + 1);
    }
  }
}

function findCopiedLines(files, before, isTouched) {
  const lineOf = ({ record: { ints, tokensAt, tokens } }, i) => ints[tokensAt + tokens + i];
  const wanted = new Map();
  const mayBeWanted = new Uint8Array(1 << 20);
  const bucketOf = (rolling) => (rolling ^ (rolling >>> 12)) & 0xfffff;
  const changed = files.filter(({ file }) => isTouched(file));
  for (const entry of changed) {
    const size = windowSizeOf(entry.file);
    eachWindow(entry, (rolling, at) => {
      if (
        isTouched(entry.file, lineOf(entry, at)) &&
        isTouched(entry.file, lineOf(entry, at + size - 1))
      ) {
        const { ints, tokensAt } = entry.record;
        const tokens = ints.subarray(tokensAt + at, tokensAt + at + size);
        const windows = wanted.get(rolling) ?? [];
        if (
          windows.length < MAX_SAME_WINDOWS &&
          new Set(tokens).size >= size * MIN_DISTINCT_TOKENS
        ) {
          windows.push({ entry, at, size, original: undefined });
          wanted.set(rolling, windows);
          mayBeWanted[bucketOf(rolling)] = 1;
        }
      }
    });
  }
  if (!wanted.size) {
    return [];
  }

  const growth = new Map();
  for (const [entries, step] of [
    [changed, 1],
    [before, -1],
  ]) {
    for (const entry of entries) {
      eachWindow(entry, (rolling) => {
        if (wanted.has(rolling)) {
          growth.set(rolling, (growth.get(rolling) ?? 0) + step);
        }
      });
    }
  }

  const order = new Map(files.map(({ file }, i) => [file, i]));
  const isLater = (a, aAt, b, bAt) =>
    a.file === b.file ? aAt > bAt : order.get(a.file) > order.get(b.file);
  const hasSameTokens = (a, aAt, b, bAt, size) => {
    for (let i = 0; i < size; i++) {
      if (
        a.record.ints[a.record.tokensAt + aAt + i] !== b.record.ints[b.record.tokensAt + bAt + i]
      ) {
        return false;
      }
    }
    return true;
  };
  for (const other of files) {
    eachWindow(other, (rolling, at) => {
      if (!mayBeWanted[bucketOf(rolling)] || !(growth.get(rolling) > 0)) {
        return;
      }
      for (const window of wanted.get(rolling)) {
        const { entry, size } = window;
        const isOverlap = entry.file === other.file && Math.abs(window.at - at) < size;
        const isCopyToo =
          isTouched(other.file, lineOf(other, at)) && isLater(other, at, entry, window.at);
        if (
          !window.original &&
          !isOverlap &&
          !isCopyToo &&
          windowSizeOf(other.file) === size &&
          hasSameTokens(entry, window.at, other, at, size)
        ) {
          window.original = { entry: other, at };
        }
      }
    });
  }

  const found = [...wanted.values()]
    .flat()
    .filter(({ original }) => original)
    .sort((a, b) => order.get(a.entry.file) - order.get(b.entry.file) || a.at - b.at);
  const runs = [];
  for (const window of found) {
    const run = runs.at(-1);
    if (
      run &&
      run.last.entry === window.entry &&
      run.last.at === window.at - 1 &&
      run.last.original.entry === window.original.entry &&
      run.last.original.at === window.original.at - 1
    ) {
      run.last = window;
    } else {
      runs.push({ first: window, last: window });
    }
  }
  const placeOf = ({ entry, at }, lastAt) => ({
    kind: 'lines',
    file: entry.file,
    from: lineOf(entry, at),
    to: lineOf(entry, lastAt),
  });
  return runs.map(({ first, last }) => {
    const length = last.at - first.at + first.size - 1;
    const originalEnd = Math.min(
      first.original.at + length,
      first.original.entry.record.tokens - 1
    );
    return {
      copy: placeOf(first, first.at + length),
      original: placeOf(first.original, originalEnd),
    };
  });
}

const describePlace = ({ kind, name, file, from, to }) => {
  const label = {
    function: `${name}()`,
    method: `${name}()`,
    test: `test '${name}'`,
    rule: name?.length > 60 ? `${name.slice(0, 60)}…` : name,
    lines: from === to ? '1 line' : `${to - from + 1} lines`,
  }[kind];
  return `${label}  ${file}:${from}`;
};

function printMatches(title, matches, maxShown) {
  if (!matches.length) {
    return;
  }
  console.log(`\n${title}\n`);
  for (const { copy, original } of matches.slice(0, maxShown)) {
    console.log(`  ${describePlace(copy)}\n    like ${describePlace(original)}\n`);
  }
  if (matches.length > maxShown) {
    console.log(`  … and ${matches.length - maxShown} more\n`);
  }
}

function isTurnedOff() {
  try {
    return gitLines('config', '--type=bool', '--default=true', SETTING)[0] === 'false';
  } catch {
    console.error(`The git setting ${SETTING} must be true or false.`);
    return false;
  }
}

async function isRunByAgent(isOff) {
  try {
    return (await import('std-env')).isAgent;
  } catch (error) {
    if (isOff) {
      return false;
    }
    throw error;
  }
}

async function main([target]) {
  const isCommit = target === '--staged';
  const isOff = isCommit && isTurnedOff();
  const isPerson = isCommit && !(await isRunByAgent(isOff));
  if (isOff && isPerson) {
    return;
  }
  const mergeHead = git(['rev-parse', '--git-path', 'MERGE_HEAD']).toString().trim();
  if (isCommit && existsSync(mergeHead)) {
    return;
  }
  const staged = isCommit
    ? gitLines('diff', '--cached', '--name-only', '--no-renames', '--diff-filter=d').filter(
        isReadable
      )
    : [];
  if (staged.length > MAX_CHANGED_FILES) {
    console.log(`Did not look for duplicates: the commit changes ${staged.length} files.`);
    return;
  }
  const { changes, before } = isCommit ? stagedChanges() : { changes: undefined, before: [] };
  if (changes?.size === 0) {
    return;
  }
  const path = relative('', target ?? '').replaceAll('\\', '/');
  const folder = path && `${path}/`;
  const isTouched = (file, line) =>
    changes
      ? changes.has(file) && (line === undefined || changes.get(file).has(line))
      : file.startsWith(folder) || `${file}/` === folder;
  const readable = isCommit ? trackedFiles() : filesOnDisk();
  if (!isCommit && !readable.some(({ file }) => isTouched(file))) {
    console.log(`Found no file to check in ${target}.`);
    return;
  }
  const [files, oldFiles] = await readRecords(readable, before);

  const blocks = findSimilarBlocks(files, oldFiles, isTouched);
  const isIn = (list, place) => list.some(({ copy }) => isSamePlace(copy, place));
  const repeated = blocks.filter(({ isHint }) => !isHint);
  const lines = findCopiedLines(files, oldFiles, isTouched).filter(
    ({ copy }) => !isIn(repeated, copy)
  );
  const duplicates = [...repeated, ...lines];
  const hints = blocks.filter(({ copy, isHint }) => isHint && !isIn(duplicates, copy));

  const maxShown = isCommit ? MAX_SHOWN : Infinity;
  const title = isCommit
    ? 'This commit repeats what already exists:'
    : `Duplicates: ${duplicates.length}`;
  printMatches(title, duplicates, maxShown);
  printMatches('These rules may say the same thing:', hints, maxShown);
  const isFound = duplicates.length + hints.length > 0;
  if (isCommit && isFound) {
    console.log('Reuse it, and amend your commit. If both should stay, say why.');
    if (isPerson) {
      console.log(`To turn this off for your own commits: git config ${SETTING} false`);
    }
    console.log();
  }
  if (!isCommit && !isFound) {
    console.log('Found no duplicates.');
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(`Could not look for duplicates: ${error.message}`);
}
