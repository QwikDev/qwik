const QUOTED = /`[^`]*`|(?<![\w`])(['"])(?:\\.|(?!\1)[^\\])*\1(?!\w)/g;

const splitOutsideQuotes = (text, separator) => {
  const masked = text.replace(QUOTED, (quoted) => '_'.repeat(quoted.length));
  const index = masked.indexOf(separator);
  return index < 0 ? [text] : [text.slice(0, index), text.slice(index + separator.length)];
};

export const withoutNote = (line) => splitOutsideQuotes(line, ' // ')[0];

const withoutMetadata = (title) =>
  title.replace(/^(?:D\d+\.\d+[:,]? )+/, '').replace(/ \(moved from .*\)$/, '');

export const readTreeLine = (line) => {
  const text = withoutNote(line).trim();
  const block = text.match(/^describe\((['"`])(.*)\1\)/);
  if (block) {
    return { kind: 'describe', title: withoutMetadata(block[2]) };
  }
  const test = text.match(/^([✓✅+~-]) ?(?:(?:\p{Extended_Pictographic}\ufe0f?[\w,-]*)+ )?(.*)$/u);
  if (test) {
    const [, mark, names] = test;
    const title = mark === '~' ? splitOutsideQuotes(names, ' -> ').at(-1) : names;
    return { kind: mark === '-' ? 'removed' : 'test', title: withoutMetadata(title) };
  }
  return { kind: text.startsWith('for (') ? 'loop' : 'other', title: text };
};
