import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { WORDS_TO_AVOID } from '../eslint-rules/test-conventions/title-words.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
const identifiers = (text: string) => text.match(/[A-Za-z_$][\w$]*/g) ?? [];
const codeSpans = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);

const skillNames = readdirSync(join(root, '.agents/skills'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const guidanceFiles = [
  'AGENTS.md',
  'CONTRIBUTING.md',
  ...readdirSync(join(root, '.agents'), { recursive: true })
    .map((path) => `.agents/${path}`)
    .filter((path) => path.endsWith('.md')),
];

const glossaryFiles = readdirSync(join(root, '.agents/glossary'))
  .filter((name) => name.endsWith('.md') && name !== 'README.md')
  .sort();

interface Bullet {
  file: string;
  section: string;
  depth: number;
  text: string;
  term?: string;
  write?: string[];
}

const bullets = glossaryFiles.flatMap((file) => {
  const lines: string[] = [];
  for (const line of read(`.agents/glossary/${file}`).split('\n')) {
    if (/^\s*- |^#|^\s*$/.test(line)) {
      lines.push(line);
    } else {
      lines[lines.length - 1] += ` ${line.trim()}`;
    }
  }
  let section = '';
  return lines.flatMap((line): Bullet[] => {
    if (line.startsWith('#')) {
      section = line.replace(/^#+ /, '');
      return [];
    }
    const bullet = line.match(/^(\s*)- (.*)$/);
    if (!bullet) {
      return [];
    }
    const entry = bullet[2].match(/^(.+?): ✅ (.+?) ❌ (.+)$/);
    return [
      {
        file,
        section,
        depth: bullet[1].length / 2,
        text: bullet[2],
        term: entry?.[1],
        write: entry?.[2].split('; '),
      },
    ];
  });
});
const entries = bullets.filter((bullet) => bullet.term) as Required<Bullet>[];
const glossaryCode = new Set(
  glossaryFiles.flatMap((file) => codeSpans(read(`.agents/glossary/${file}`)).flatMap(identifiers))
);

const trackedFiles = execFileSync('git', ['ls-files', 'packages', 'starters'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\n')
  .filter((path) => path && !path.startsWith('packages/docs/'));

const publicExports = new Set(
  trackedFiles
    .filter((path) => path.endsWith('.api.md'))
    .flatMap((path) => [
      ...read(path).matchAll(
        /((?:\/\/[^\n]*\n)+)export (?:declare )?(?:const|function|class) (?!enum\b|_)([A-Za-z_$][\w$]*)/g
      ),
    ])
    .filter((match) => match[1].includes('@public'))
    .map((match) => match[2])
);

const EXPORTS_WITHOUT_AN_ENTRY: Record<string, string[]> = {
  'the JSX runtime, since authors write JSX': ['Fragment', 'jsxDEV', 'jsxs'],
  'platform plumbing': ['getPlatform', 'getTestPlatform', 'setPlatform', 'setServerPlatform'],
  'deprecated, with no replacement to name': ['getQwikPrefetchWorkerScript', 'setupServiceWorker'],
  'the QRL form of a $ function': ['routeActionQrl', 'workerQrl'],
  'helpers with no word to avoid': ['getParentDir', 'versions'],
};
const exportsWithoutAnEntry = Object.values(EXPORTS_WITHOUT_AN_ENTRY).flat();

describe('skills', () => {
  test('GIVEN a folder in `.agents/skills` THEN its `SKILL.md` is named after it, with the `qwik-` prefix', () => {
    const names = skillNames.map(
      (name) => read(`.agents/skills/${name}/SKILL.md`).match(/^name: (.+)$/m)?.[1]
    );

    expect(names).toEqual(skillNames);
    expect(skillNames.filter((name) => !name.startsWith('qwik-'))).toEqual([]);
  });

  test('GIVEN the Skill Selection table of `AGENTS.md` THEN it lists every skill folder and nothing else', () => {
    const table = read('AGENTS.md').split('### Skill Selection')[1].split('\n### ')[0];
    const rows = [...table.matchAll(/^\| `(qwik-[a-z0-9-]+)`/gm)].map((match) => match[1]);

    expect(rows.sort()).toEqual(skillNames);
  });

  test('GIVEN a `qwik-` skill named in the guidance THEN that skill exists', () => {
    const unknown = guidanceFiles.flatMap((path) =>
      codeSpans(read(path))
        .filter((code) => /^qwik-[a-z0-9-]+$/.test(code) && !skillNames.includes(code))
        .map((code) => `${path}: ${code}`)
    );

    expect(unknown).toEqual([]);
  });

  test('GIVEN a section of a `qwik-` skill named in the guidance THEN that skill has the section', () => {
    const pointers = guidanceFiles.flatMap((path) =>
      [
        ...read(path)
          .replace(/\s+/g, ' ')
          .matchAll(/\b[Tt]he ([A-Z][^.,;:`]*) section of the `(qwik-[a-z0-9-]+)` skill/g),
      ].map(([, section, skill]) => ({ path, section, skill }))
    );
    const headings = (skill: string) =>
      [
        ...read(`.agents/skills/${skill}/SKILL.md`)
          .replace(/^```[\s\S]*?^```/gm, '')
          .matchAll(/^#+ (?:\d+\. )?(.+)$/gm),
      ].map((match) => match[1]);

    expect(pointers).not.toEqual([]);
    expect(pointers.filter(({ section, skill }) => !headings(skill).includes(section))).toEqual([]);
  });

  test('GIVEN a section of `.agents/shared-sections.md` named in the guidance THEN the file has the section', () => {
    const named = guidanceFiles.flatMap((path) =>
      [
        ...read(path)
          .replace(/\s+/g, ' ')
          .matchAll(/\b[Tt]he ([A-Z][^.,;:`]*) section of `\.agents\/shared-sections\.md`/g),
      ].map((match) => match[1])
    );
    const sections = [
      ...read('.agents/shared-sections.md')
        .replace(/^```[\s\S]*?^```/gm, '')
        .matchAll(/^## (?:\p{Extended_Pictographic}\ufe0f? )?(.+)$/gmu),
    ].map((match) => match[1]);

    expect(named).not.toEqual([]);
    expect(named.filter((section) => !sections.includes(section))).toEqual([]);
  });

  test('GIVEN `scripts/triage.ts` THEN the `qwik-triage` skill it reads has both rule headings', () => {
    expect(read('scripts/triage.ts')).toContain("'.agents/skills/qwik-triage/SKILL.md'");
    const skill = read('.agents/skills/qwik-triage/SKILL.md');

    expect(skill).toContain('\n## Issue Rules\n');
    expect(skill).toContain('\n## PR Rules\n');
  });
});

describe('glossary', () => {
  test('GIVEN a file in `.agents/glossary` THEN its `README.md` links to it', () => {
    const linked = [...read('.agents/glossary/README.md').matchAll(/\]\(([a-z-]+\.md)\)/g)].map(
      (match) => match[1]
    );

    expect(linked.sort()).toEqual(glossaryFiles);
  });

  test('GIVEN a bullet THEN it is an entry with ✅ and ❌, or a label with entries under it', () => {
    const malformed = bullets.filter((bullet, index) => {
      const next = bullets[index + 1];
      const isLabel =
        !/[✅❌]/.test(bullet.text) && next?.file === bullet.file && next.depth > bullet.depth;
      return !bullet.term && !isLabel;
    });

    expect(malformed.map((bullet) => `${bullet.file}: ${bullet.text}`)).toEqual([]);
  });

  test('GIVEN an entry THEN its ✅ words start with its term', () => {
    const offTerm = entries.filter((entry) => !entry.write[0].startsWith(entry.term));

    expect(offTerm.map((entry) => `${entry.file}: ${entry.text}`)).toEqual([]);
  });

  test('GIVEN a code term outside the Browser sections THEN the source still has it', () => {
    const sourceCode = new Set(
      trackedFiles
        .filter(
          (path) =>
            /\.(ts|tsx|mts|mjs|js|jsx|rs|md|mdx|json)$/.test(path) &&
            !/\.(unit|spec|e2e|test|bench)\.|\/tests?\/|snapshots\/|CHANGELOG/.test(path)
        )
        .flatMap((path) => identifiers(read(path)))
    );
    const gone = entries
      .filter((entry) => entry.section !== 'Browser')
      .flatMap((entry) =>
        codeSpans(entry.term)
          .flatMap(identifiers)
          .filter((word) => word.length > 2 && !sourceCode.has(word))
          .map((word) => `${entry.file}: ${entry.term} (${word})`)
      );

    expect(gone).toEqual([]);
  });

  test('GIVEN a public export in an API report THEN the glossary names it, unless it is listed as needing no entry', () => {
    const unnamed = [...publicExports].filter(
      (name) => !glossaryCode.has(name) && !exportsWithoutAnEntry.includes(name)
    );

    expect(unnamed.sort()).toEqual([]);
  });

  test('GIVEN an export listed as needing no entry THEN it is still public and the glossary does not name it', () => {
    const stale = exportsWithoutAnEntry.filter(
      (name) => !publicExports.has(name) || glossaryCode.has(name)
    );

    expect(stale).toEqual([]);
  });

  test('GIVEN a glossary term in `title-words.mjs` THEN an entry has that term', () => {
    const terms = WORDS_TO_AVOID.flatMap((word) => word.glossaryTerm ?? []);
    const known = entries.map((entry) => entry.term);

    expect(terms.filter((term) => !known.includes(term))).toEqual([]);
  });
});
