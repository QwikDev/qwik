import { readFileSync } from 'node:fs';

const FILE = /^\S+\.(?:unit|spec|e2e)\.\w+$/;

const startsOf = (title) => {
  const then = title.search(/(?:^| )THEN /);
  if (then <= 0) {
    return [title];
  }
  const steps = title.slice(0, then);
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
  const text = line.replace(/ \/\/ .*$/, '').trim();
  if (FILE.test(text)) {
    flush();
    file = text;
    continue;
  }
  const block = text.match(/^describe\((['"`])(.*)\1\)/);
  const planned = text.match(/^[✓✅+~] ?(?:(?:\p{Extended_Pictographic}\ufe0f?[\w,-]*)+ )?(.*)$/u);
  const isLoop = text.startsWith('for (');
  if (!block && !planned && !isLoop) {
    continue;
  }
  if (!line.startsWith(' ')) {
    if (block || isInBlock) {
      flush();
    }
    isInBlock = !!block;
  }
  const title = (block?.[2] ?? planned?.[1].split(' -> ').pop() ?? text).replace(
    / \(today, .*\)$/,
    ''
  );
  for (const start of isLoop ? [title] : startsOf(title)) {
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
