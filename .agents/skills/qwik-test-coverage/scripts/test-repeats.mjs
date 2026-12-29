import { readFileSync } from 'node:fs';
import { readTreeLine } from './tree-lines.mjs';

const FILE = /^\S+\.(?:unit|spec|e2e|test)\.\w+$/;

const startsOf = (title) => {
  const then = title.search(/(?:^| )THEN /);
  if (then === 0 || (then < 0 && !/^(?:GIVEN|WHEN) /.test(title))) {
    return [title];
  }
  const steps = then < 0 ? title : title.slice(0, then);
  const ends = [...steps.matchAll(/ (?=(?:GIVEN|WHEN) )|, (?=(?:and|then) )/g)].map((m) => m.index);
  return [...ends, steps.length].map((end) => steps.slice(0, end));
};

const repeats = [];
let file;
let linesByStart = new Map();
let isInBlock = false;

const flush = () => {
  const found = [...linesByStart].filter(([, lines]) => lines.length > 1);
  for (const [start, lines] of found) {
    const isCovered = found.some(
      ([other, otherLines]) =>
        other !== start && other.startsWith(start) && `${otherLines}` === `${lines}`
    );
    if (!isCovered) {
      repeats.push({ file, text: `- lines ${lines.join(', ')}: ${start}` });
    }
  }
  linesByStart = new Map();
};

const input = readFileSync(process.argv[2] ?? 0, 'utf8');
for (const [index, line] of input.split('\n').entries()) {
  const { kind, title } = readTreeLine(line);
  if (kind === 'other' && FILE.test(title)) {
    flush();
    file = title;
    continue;
  }
  if (kind === 'other' || kind === 'removed') {
    continue;
  }
  if (!line.startsWith(' ')) {
    if (kind === 'describe' || isInBlock) {
      flush();
    }
    isInBlock = kind === 'describe';
  }
  const comparedTitle = title.replace(/ \(today, .*\)$/, '');
  for (const start of kind === 'loop' ? [title] : startsOf(comparedTitle)) {
    linesByStart.set(start, [...(linesByStart.get(start) ?? []), index + 1]);
  }
}
flush();

const files = [...new Set(repeats.map((repeat) => repeat.file))];
const lists = files.map((name) => {
  const lines = repeats.filter((repeat) => repeat.file === name).map((repeat) => repeat.text);
  return `\`${name}\`\n${lines.join('\n')}\n`;
});
process.stdout.write(lists.join('\n') || 'Nothing repeats.\n');
