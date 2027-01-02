import { readFileSync } from 'node:fs';
import { withoutNote } from '../../qwik-test-coverage/scripts/tree-lines.mjs';

const input = readFileSync(process.argv[2] ?? 0, 'utf8');
const escape = (text) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
const output = [];
const openDepths = [];
let tests = [];

const flushTests = () => {
  if (tests.length) {
    output.push(tests.map(escape).join('<br>\n'));
    tests = [];
  }
};

const closeTo = (depth) => {
  while (openDepths.length && openDepths.at(-1) >= depth) {
    flushTests();
    openDepths.pop();
    output.push('</blockquote></details>');
  }
};

for (const line of input.split('\n')) {
  const text = withoutNote(line).trim();
  if (!text || text.startsWith('```')) {
    continue;
  }
  const depth = (line.length - line.trimStart().length) / 2;
  const describe =
    text.match(/^describe\((['"`])(.*)\1\)(.*)$/) ?? text.match(/^()()(for \(const .*\))$/);
  const isFile = depth === 0 && !describe && !/^[✓✅+~-]/.test(text);
  if (!describe && !isFile) {
    closeTo(depth);
    tests.push(text);
    continue;
  }
  const level = describe ? depth : -1;
  closeTo(level);
  flushTests();
  const summary = describe ? escape(describe[2] + describe[3]) : `<code>${escape(text)}</code>`;
  output.push(`<details open><summary>${summary}</summary><blockquote>`);
  openDepths.push(level);
}
closeTo(-1);

process.stdout.write(`${output.join('\n')}\n`);
