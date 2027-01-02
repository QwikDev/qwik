import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';
import { parseDocument } from 'yaml';
import { WORDS_TO_AVOID } from '../eslint-rules/test-conventions/title-words.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
const identifiers = (text: string) => text.match(/[A-Za-z_$][\w$]*/g) ?? [];
const codeNames = (path: string) => {
  const text = read(path);
  if (!/\.[cm]?[jt]sx?$/.test(path)) {
    return identifiers(path.endsWith('.rs') ? text.replace(/\/\/.*/g, '') : text);
  }
  const names: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
      names.push(node.text);
    } else if (ts.isStringLiteralLike(node) && /^[\w$.]+$/.test(node.text)) {
      names.push(...identifiers(node.text));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest));
  return names;
};
const codeSpans = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
const codeIn = (path: string) =>
  [...read(path).matchAll(/(`+)([\s\S]+?)\1/g)].map((match) => match[2]).join('\n');
const headings = (path: string) =>
  [
    ...read(path)
      .replace(/^(`{3,})[\s\S]*?^\1$/gm, '')
      .matchAll(/^#+ (.+)$/gm),
  ].map((match) => match[1].toLowerCase());

const skillNames = readdirSync(join(root, '.agents/skills'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const skillHeaders = skillNames.map((name) =>
  parseDocument(read(`.agents/skills/${name}/SKILL.md`).match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? '')
);

const guidanceFiles = [
  'AGENTS.md',
  'CONTRIBUTING.md',
  'packages/optimizer/README.md',
  ...readdirSync(join(root, '.agents'), { recursive: true })
    .map((path) => `.agents/${path}`.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.md')),
];

const glossaryFiles = readdirSync(join(root, '.agents/glossary'))
  .filter((name) => name.endsWith('.md'))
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
const namesWithAnEntry = (glossary: Required<Bullet>[]) =>
  new Set(
    glossary
      .flatMap(({ term, write }) => [term, ...write])
      .flatMap((word) => word.match(/^`<?([A-Za-z_$][\w$]*)(?:\(\)|>)?`$/)?.[1] ?? [])
  );
const glossaryNames = namesWithAnEntry(entries);

const repoFiles = execFileSync('git', ['ls-files'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .split('\n')
  .filter(Boolean);
const trackedFiles = repoFiles.filter(
  (path) => /^(packages|starters)\//.test(path) && !path.startsWith('packages/docs/')
);

const publicExportReports = trackedFiles
  .filter((path) => path.endsWith('.api.md'))
  .flatMap((path) => [
    ...read(path).matchAll(
      /((?:\/\/[^\n]*\n)+)export (?:declare )?(?:const|function|class) (?!enum\b|_)([A-Za-z_$][\w$]*)/g
    ),
  ])
  .filter((match) => match[1].includes('@public'));
const ENTRIES_WITHOUT_A_REPORT = [
  'packages/devtools/plugin/src/plugin/index.ts',
  'packages/mcp/src/index.ts',
  'packages/qwik-react/src/index.qwik.ts',
  'packages/qwik-react/src/vite.ts',
  'packages/qwik-utils/src/index.qwik.ts',
];
const undescribedExports = (entry: string): string[] =>
  ts
    .createSourceFile(entry, read(entry), ts.ScriptTarget.Latest, true)
    .statements.flatMap((node) => {
      if (
        ts.isExportDeclaration(node) &&
        node.exportClause &&
        ts.isNamedExports(node.exportClause)
      ) {
        const names = node.exportClause.elements.map((element) => element.name.text);
        const module = posix.join(dirname(entry), (node.moduleSpecifier as ts.StringLiteral).text);
        const source = [`${module}.ts`, `${module}.tsx`].find((path) => repoFiles.includes(path))!;
        return node.isTypeOnly
          ? []
          : undescribedExports(source).filter((name) => names.includes(name));
      }
      const isExported =
        ts.canHaveModifiers(node) &&
        ts.getModifiers(node)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
      const isDescribed = ts
        .getJSDocCommentsAndTags(node)
        .some((doc) => doc.comment && ts.isJSDoc(doc));
      if (!isExported || isDescribed) {
        return [];
      }
      if (ts.isVariableStatement(node)) {
        return node.declarationList.declarations.map(({ name }) => name.getText());
      }
      return ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) ? [node.name!.text] : [];
    });
const publicExports = new Set(publicExportReports.map((match) => match[2]));

const EXPORTS_WITHOUT_AN_ENTRY: Record<string, string[]> = {
  'the JSX runtime, since authors write JSX': ['Fragment', 'jsx', 'jsxDEV', 'jsxs'],
  'old names, which the glossary lists under ❌': [
    'QWIK_CITY_SCROLLER',
    'QwikCityMockProvider',
    'QwikCityProvider',
    'createQwikCity',
    'qwikCity',
    'qwikRollup',
  ],
  'platform plumbing': ['getPlatform', 'getTestPlatform', 'setPlatform', 'setServerPlatform'],
  'deprecated, with no replacement to name': ['getQwikPrefetchWorkerScript', 'setupServiceWorker'],
  'the QRL form of a $ function': ['routeActionQrl', 'workerQrl'],
  'helpers with no word to avoid': ['getParentDir', 'version', 'versions'],
};
const exportsWithoutAnEntry = Object.values(EXPORTS_WITHOUT_AN_ENTRY).flat();

const EXPORTS_WITHOUT_A_DESCRIPTION = `
  AbortMessage Each Form Fragment Link Pending QWIK_ROUTER_SCROLLER Q_ROUTE QwikRouterMockProvider
  RedirectMessage RenderOnce Reveal RewriteMessage RouterOutlet SSRComment SSRRaw SSRStream
  SSRStreamBlock ServerError Show SkipRender azureSwaAdapter cloudRunAdapter
  cloudflarePagesAdapter createOptimizer createQwikRouter domRender emulateExecutionOfQwikFuncs
  event$ expectDOM extendConfig getErrorHtml getParentDir getTestPlatform globalAction$ isSignal
  mergeHeadersCookies netlifyEdgeAdapter qwikReact qwikRolldown qwikRouter qwikify$ qwikifyQrl
  server$ setServerPlatform ssgAdapter ssrRenderToDom useContent useHttpStatus useId useLocation
  useNavigate validator$ vercelEdgeAdapter versions viteAdapter vnode_fromJSX walkJSX worker$
  workerQrl zod$
`
  .trim()
  .split(/\s+/);

const PNPM_COMMANDS = ['add', 'create', 'exec', 'i', 'install', 'link', 'playwright', 'vitest'];
const PATHS_FROM_ELSEWHERE: Record<string, string[]> = {
  'names used in a template': [
    'file.ts',
    'file.unit.ts',
    'other-file.ts',
    'references/x.md',
    'router/navigation.md',
    'trees.md',
  ],
  'made by a build or a request': ['llms.txt', 'q-manifest.json', 'q-route.json'],
};
const NAMES_FROM_ELSEWHERE: Record<string, string[]> = {
  'names used in a template': [
    'codeSnippet',
    'fooQrl',
    'minimalReproduction',
    'requestOrBundle',
    'withA',
    'withB',
    'x_does_y',
  ],
  'shapes of generated names': ['$props$', 'q_qrl_', 'x$'],
  "an agent's own tools": ['AskUserQuestion', 'use_worktree'],
  'pnpm and Linux': ['ERR_PNPM_IGNORED_BUILDS', 'VmData'],
};

const PATH = /(?<![\w@$./-])[\w@$.()[\]-]+(?:\/[\w@$.()[\]-]+)*/g;
const isRepoPath = (path: string) =>
  !/(^|\/)(dist|bindings)(\/|$)/.test(path) &&
  (/^(packages|e2e|scripts|starters|eslint-rules|\.agents|\.changeset|\.github)\//.test(path) ||
    /^\w.*\.(tsx?|mjs|rs|mdx?|ya?ml|json|txt|html)$/.test(path));

describe('skills', () => {
  test('GIVEN a folder in `.agents/skills` THEN its `SKILL.md` is named after it, with the `qwik-` prefix', () => {
    const names = skillHeaders.map((header) => header.get('name'));

    expect(names).toEqual(skillNames);
    expect(skillNames.filter((name) => !name.startsWith('qwik-'))).toEqual([]);
  });

  test('GIVEN a skill THEN its header is valid YAML', () => {
    const errors = skillHeaders.flatMap((header, index) =>
      header.errors.map((error) => `${skillNames[index]}: ${error.message}`)
    );

    expect(errors).toEqual([]);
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
    const sections = (skill: string) =>
      headings(`.agents/skills/${skill}/SKILL.md`).map((heading) => heading.replace(/^\d+\. /, ''));

    expect(pointers).not.toEqual([]);
    expect(
      pointers.filter(({ section, skill }) => !sections(skill).includes(section.toLowerCase()))
    ).toEqual([]);
  });

  test('GIVEN a relative link in the guidance THEN its file and its section exist', () => {
    const links = guidanceFiles.flatMap((path) =>
      [...read(path).matchAll(/\]\((?!\w+:)([^)#\s]*)(?:#([^)\s]+))?\)/g)].map(
        ([, file, anchor]) => ({
          path,
          target: file ? join(dirname(path), file) : path,
          anchor,
        })
      )
    );
    const anchors = (path: string) =>
      headings(path).map((heading) =>
        heading.replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-')
      );

    expect(links).not.toEqual([]);
    expect(
      links.filter(
        ({ target, anchor }) =>
          !existsSync(join(root, target)) || (anchor && !anchors(target).includes(anchor))
      )
    ).toEqual([]);
  });

  test('GIVEN a reference file of `qwik-prose` THEN its first line names the skills that link to it', () => {
    const references = readdirSync(join(root, '.agents/skills/qwik-prose/references'));
    const firstLines = references.map(
      (file) => read(`.agents/skills/qwik-prose/references/${file}`).split('\n')[0]
    );
    const usedBy = references.map((file) => {
      const skills = skillNames.filter((name) =>
        read(`.agents/skills/${name}/SKILL.md`).includes(`(../qwik-prose/references/${file}`)
      );
      return `<!-- Used by ${skills.join(', ')} -->`;
    });

    expect(firstLines).toEqual(usedBy);
  });

  test('GIVEN `scripts/triage.ts` THEN the `qwik-triage` skill it reads has both rule headings', () => {
    expect(read('scripts/triage.ts')).toContain("'.agents/skills/qwik-triage/SKILL.md'");
    const skill = read('.agents/skills/qwik-triage/SKILL.md');

    expect(skill).toContain('\n## Issue Rules\n');
    expect(skill).toContain('\n## PR Rules\n');
  });
});

describe('names in the guidance', () => {
  const guidance = guidanceFiles.filter((path) => !path.startsWith('.agents/glossary/'));
  const unknown = (names: string[], isKnown: (name: string) => boolean) =>
    [...new Set(names)].filter((name) => !isKnown(name)).sort();
  const listed = (names: Record<string, string[]>) => Object.values(names).flat().sort();

  test('GIVEN a path THEN the repo has it, unless it is listed as from elsewhere', () => {
    const paths = guidance
      .flatMap((path) => codeIn(path).match(PATH) ?? [])
      .map((path) => path.replace(/^(\.\.?\/)+|\.$/g, ''))
      .filter(isRepoPath);

    expect(
      unknown(paths, (path) => repoFiles.some((file) => `/${file}/`.includes(`/${path}/`)))
    ).toEqual(listed(PATHS_FROM_ELSEWHERE));
  });

  test('GIVEN a `pnpm` script THEN the root `package.json` has it, or the one that `-C` or `--filter` names', () => {
    const packages = repoFiles
      .filter((path) => /(^|\/)package\.json$/.test(path))
      .map((path) => ({ folder: dirname(path), ...JSON.parse(read(path)) }));
    const isKnown = (command: string, scope = '.') => {
      const target = packages.find(({ folder, name }) => folder === scope || name === scope);
      return target && (PNPM_COMMANDS.includes(command) || command in (target.scripts ?? {}));
    };
    const commands = guidance.flatMap((path) => [
      ...codeIn(path).matchAll(/\bpnpm (?:(?:-C|--filter) (\S+) )?([a-z][\w.:-]*)/g),
    ]);

    expect(
      commands.filter(([, scope, command]) => !isKnown(command, scope)).map(([command]) => command)
    ).toEqual([]);
  });

  test('GIVEN a code name THEN the source has it, unless it is listed as from elsewhere', () => {
    const names = guidance
      .flatMap((path) =>
        identifiers(codeIn(path).replace(PATH, (word) => (isRepoPath(word) ? '' : word)))
      )
      .filter((name) => /[a-z][A-Z]|\w_|\w\$/.test(name) && !/[XYZ]$/.test(name));
    const missing = new Set(names);
    const source = repoFiles.filter(
      (path) =>
        /\.(tsx?|mts|mjs|cjs|jsx?|rs|json|ya?ml)$/.test(path) &&
        !/^\.agents\/|snapshots\//.test(path)
    );
    for (const path of source) {
      // Parsing every file took up to 11 s on Windows
      if (identifiers(read(path)).some((name) => missing.has(name))) {
        codeNames(path).forEach((name) => missing.delete(name));
      }
    }

    expect([...missing].sort()).toEqual(listed(NAMES_FROM_ELSEWHERE));
  });

  test('GIVEN a package THEN the Monorepo Map of `AGENTS.md` lists its name and its folder', () => {
    const map = read('AGENTS.md').split('## Monorepo Map')[1].split('\n## ')[0];
    const rows = [...map.matchAll(/^\| `([^`]+)` +\| `(packages\/[^`]+)`/gm)].map(
      ([, name, folder]) => `${folder}: ${name}`
    );
    const packages = repoFiles
      .filter((path) => /^packages\/[^/]+\/package\.json$/.test(path))
      .map((path) => `${dirname(path)}: ${JSON.parse(read(path)).name}`);

    expect(rows.sort()).toEqual(packages.sort());
  });
});

test('GIVEN a public function, component or class THEN its JSDoc describes it, unless it is listed as missing one', () => {
  const undescribed = publicExportReports
    .filter(([, tags]) => tags.includes('(undocumented)') && !tags.includes('@deprecated'))
    .map(([, , name]) => name)
    .concat(ENTRIES_WITHOUT_A_REPORT.flatMap(undescribedExports));

  expect([...new Set(undescribed)].sort()).toEqual(EXPORTS_WITHOUT_A_DESCRIPTION);
});

describe('glossary', () => {
  test('GIVEN a file in `.agents/glossary` THEN the `qwik-prose` skill lists it', () => {
    const paths = codeSpans(read('.agents/skills/qwik-prose/SKILL.md'))
      .filter((code) => /^\.agents\/glossary\/.+\.md$/.test(code))
      .map((path) => path.replace('.agents/glossary/', ''));

    expect(paths.sort()).toEqual(glossaryFiles);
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
      (name) => !glossaryNames.has(name) && !exportsWithoutAnEntry.includes(name)
    );

    expect(unnamed.sort()).toEqual([]);
  });

  test('GIVEN no `$()` entry THEN `$` counts as unnamed, even with a `$` boundary entry', () => {
    const others = entries.filter((entry) => entry.term !== '`$()`');

    expect(others.map((entry) => entry.term)).toContain('`$` boundary');
    expect(glossaryNames).toContain('$');
    expect(namesWithAnEntry(others)).not.toContain('$');
  });

  test('GIVEN an export listed as needing no entry THEN it is still public and the glossary does not name it', () => {
    const stale = exportsWithoutAnEntry.filter(
      (name) => !publicExports.has(name) || glossaryNames.has(name)
    );

    expect(stale).toEqual([]);
  });

  test('GIVEN a glossary term in `title-words.mjs` THEN an entry has that term', () => {
    const terms = WORDS_TO_AVOID.flatMap((word) => word.glossaryTerm ?? []);
    const known = entries.map((entry) => entry.term);

    expect(terms.filter((term) => !known.includes(term))).toEqual([]);
  });
});
