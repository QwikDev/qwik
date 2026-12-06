import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { betaTrimmed, exportedNames, importPaths, parseApiReport, typeLists } from './api-report';

/** Wraps declarations the way API Extractor writes a report. */
const report = (declarations: string) =>
  `## API Report File for "@qwik.dev/core"\n\n\`\`\`ts\n\n${declarations}\n\n\`\`\`\n`;
const parse = (entry: string, declarations: string, listed?: string[]) =>
  parseApiReport(entry, report(declarations), listed && new Set(listed));
const names = (entry: string, declarations: string, listed?: string[]) =>
  parse(entry, declarations, listed).map((declaration) => declaration.name);

describe('parseApiReport', () => {
  test('gives one entry per declaration, with its comments: useSignal and Signal give two entries', () => {
    expect(
      parse(
        'qwik.core',
        '// @public\nexport const useSignal: UseSignal;\n\n// @public\nexport interface Signal<T> {\n    value: T;\n}',
        ['useSignal', 'Signal']
      )
    ).toEqual([
      {
        entry: 'qwik.core',
        name: 'useSignal',
        text: '// @public\nexport const useSignal: UseSignal;',
        importPath: '@qwik.dev/core',
      },
      {
        entry: 'qwik.core',
        name: 'Signal',
        text: '// @public\nexport interface Signal<T> {\n    value: T;\n}',
        importPath: '@qwik.dev/core',
      },
    ]);
  });

  test('keeps every overload: two useServerData declarations give two entries', () => {
    const declarations = parse(
      'qwik.core',
      '// @public\nexport function useServerData<T>(key: string): T | undefined;\n\n// @public\nexport function useServerData<T, B = T>(key: string, defaultValue: B): T | B;',
      []
    );
    expect(declarations.map(({ name, text }) => [name, text.includes('defaultValue')])).toEqual([
      ['useServerData', false],
      ['useServerData', true],
    ]);
  });

  test('names a const enum by its identifier: export const enum CatchPhase gives CatchPhase', () => {
    expect(
      names('qwik.core', '// @public\nexport const enum CatchPhase {\n    Error = 1\n}', [])
    ).toEqual(['CatchPhase']);
  });

  test('leaves out @internal declarations: an @internal _jsxSorted beside a public useSignal gives only useSignal', () => {
    expect(
      names(
        'qwik.core',
        '// @internal\nexport const _jsxSorted: () => void;\n\n// @public\nexport const useSignal: UseSignal;',
        ['useSignal']
      )
    ).toEqual(['useSignal']);
  });

  test('lists re-exported names: export { h as createElement } gives createElement', () => {
    expect(names('qwik.core', 'export { h }\n\nexport { h as createElement }', [])).toEqual([
      'h',
      'createElement',
    ]);
  });

  test('names a renamed export by its exported name, with the signature: function h exported as createElement gives createElement and h', () => {
    const declarations = parse(
      'qwik.core',
      '// @public\nfunction h(type: string): JSXNode;\nexport { h as createElement }\nexport { h }',
      []
    );
    expect(declarations.map(({ name }) => name)).toEqual(['createElement', 'h']);
    expect(declarations.every(({ text }) => text.includes('function h(type: string)'))).toBe(true);
  });

  test('finds the declaration an export clause names in another chunk: class DomContainer exported as _DomContainer gives _DomContainer with the class', () => {
    const declarations = parse(
      'qwik.core',
      '// @public (undocumented)\nclass DomContainer {\n    qContainer: string;\n}\n\nexport { DomContainer }\nexport { DomContainer as _DomContainer }',
      []
    );
    expect(declarations.map(({ name }) => name)).toEqual(['DomContainer', '_DomContainer']);
    expect(declarations[1].text).toContain('class DomContainer {');
  });

  test('leaves out API Extractor warnings: an interface under a forgotten-export warning gives its text without the warnings', () => {
    const [declaration] = parse(
      'qwik.core',
      '// Warning: (ae-forgotten-export) The symbol "DOMAttributesBase" needs to be exported by the entry point index.d.ts\n//\n// @public\nexport interface DOMAttributes extends DOMAttributesBase {\n    // Warning: (ae-forgotten-export) The symbol "QwikEvents" needs to be exported by the entry point index.d.ts\n    //\n    // (undocumented)\n    on: QwikEvents;\n}',
      []
    );
    expect(declaration.text).toBe(
      '// @public\nexport interface DOMAttributes extends DOMAttributesBase {\n    // (undocumented)\n    on: QwikEvents;\n}'
    );
  });

  test('reads a report with Windows line endings: a CRLF report gives the same entries', () => {
    const lf = report('// @public\nexport const useSignal: UseSignal;');
    const listed = new Set(['useSignal']);
    expect(parseApiReport('qwik.core', lf.replaceAll('\n', '\r\n'), listed)).toEqual(
      parseApiReport('qwik.core', lf, listed)
    );
  });

  test('stops on a report without a declaration block: a report missing its ts fence throws', () => {
    expect(() => parseApiReport('qwik.testing', '## API Report File')).toThrow(
      'API report "qwik.testing" has no declaration block.'
    );
  });

  test('stops on a report missing from importPaths: qwik.brand-new throws', () => {
    expect(() => parseApiReport('qwik.brand-new', report('export { h }'))).toThrow(
      'No import path declared for API report "qwik.brand-new".'
    );
  });

  test('stops on a report whose published types list names by hand, without that list: qwik.core without listed names throws', () => {
    expect(() => parseApiReport('qwik.core', report('export { h }'))).toThrow(
      'API report "qwik.core" needs the names qwik/public.d.ts exports.'
    );
  });
});

describe('exportedNames', () => {
  test('reads a hand-kept types file by exported name: a list with comments and QwikJSX as JSX gives $, event$ and JSX', () => {
    const source =
      "export {\n  $,\n  // TODO remove this\n  event$,\n  QwikJSX as JSX,\n} from './dist/core-internal.js';\n";
    expect([...exportedNames(source).keys()]).toEqual(['$', 'event$', 'JSX']);
  });

  test('reads type-only exports: export { type A } and export type { B } give A and B', () => {
    const source = "export { type A } from './a';\nexport type { B } from './b';\n";
    expect([...exportedNames(source).keys()]).toEqual(['A', 'B']);
  });
});

describe('importPath', () => {
  const importPathOf = (entry: string, declaration: string) =>
    parse(entry, declaration)[0].importPath;
  const importPathsOf = (entry: string, declarations: string, listed?: string[]) =>
    parse(entry, declarations, listed).map(({ name, importPath }) => [name, importPath]);

  test('names the entry point of a public declaration: middleware.node gives @qwik.dev/router/middleware/node', () => {
    expect(
      importPathOf('middleware.node', '// @public\nexport function createQwikRouter(): void;')
    ).toBe('@qwik.dev/router/middleware/node');
  });

  test('follows the published core types: useSignal, which public.d.ts lists, gives @qwik.dev/core, and PropFunction, which it leaves out, gives @qwik.dev/core/internal', () => {
    expect(
      importPathsOf(
        'qwik.core',
        '// @public\nexport const useSignal: UseSignal;\n\n// @public\nexport type PropFunction<T> = QRL<T>;',
        ['useSignal']
      )
    ).toEqual([
      ['useSignal', '@qwik.dev/core'],
      ['PropFunction', '@qwik.dev/core/internal'],
    ]);
  });

  test('matches a hand-kept list by exported name: a list with only QwikJSX as JSX gives JSX from @qwik.dev/core and QwikJSX from @qwik.dev/core/internal', () => {
    expect(
      importPathsOf(
        'qwik.core',
        '// @public (undocumented)\nnamespace QwikJSX {\n}\nexport { QwikJSX as JSX }\nexport { QwikJSX }',
        ['JSX']
      )
    ).toEqual([
      ['JSX', '@qwik.dev/core'],
      ['QwikJSX', '@qwik.dev/core/internal'],
    ]);
  });

  test('leaves out a server name the published types leave out: getQwikLoaderScript gives @qwik.dev/core/server, StreamingOptions gives no entry', () => {
    expect(
      importPathsOf(
        'qwik.server',
        '// @public\nexport function getQwikLoaderScript(): string;\n\n// @public (undocumented)\nexport interface StreamingOptions {\n}',
        ['getQwikLoaderScript']
      )
    ).toEqual([['getQwikLoaderScript', '@qwik.dev/core/server']]);
  });

  test('leaves out a router declaration the trimmed types drop: an @alpha usePreview gives no entry, @beta omitProps gives @qwik.dev/router', () => {
    expect(
      importPathsOf(
        'qwik-router.runtime',
        '// @alpha\nexport const usePreview: () => void;\n\n// @beta\nexport function omitProps(): void;'
      )
    ).toEqual([['omitProps', '@qwik.dev/router']]);
  });

  test('follows the release tag of the declaration, not of its members: a public router interface with an @internal member gives @qwik.dev/router', () => {
    expect(
      importPathOf(
        'qwik-router.runtime',
        '// @public\nexport interface LinkProps {\n    // @internal (undocumented)\n    _reload?: boolean;\n}'
      )
    ).toBe('@qwik.dev/router');
  });

  test('leaves out a report without a public entry point: qwik-router.service-worker gives no entries', () => {
    expect(names('qwik-router.service-worker', 'export { h }')).toEqual([]);
  });

  describe('against the published packages', () => {
    const packagesFolder = fileURLToPath(new URL('../../', import.meta.url));
    const require = createRequire(import.meta.url);
    const packageJson = (name: string) => require.resolve(`${name}/package.json`);
    const packageOf = (path: string) =>
      ['@qwik.dev/core', '@qwik.dev/router'].find(
        (name) => path === name || path.startsWith(`${name}/`)
      );
    /** The types file the package exports for an import path. */
    const typesOf = (path: string) => {
      const name = packageOf(path);
      if (!name) {
        return undefined;
      }
      const target = JSON.parse(readFileSync(packageJson(name), 'utf8')).exports[
        `.${path.slice(name.length)}`
      ];
      const declared: string | undefined = target?.types ?? target?.import?.types;
      return declared && { declared, file: join(dirname(packageJson(name)), declared) };
    };

    test('is a subpath its package exports, for every report in importPaths', () => {
      const unexported = Object.values(importPaths).filter(
        (path) => path !== null && !typesOf(path)
      );
      expect(unexported).toEqual([]);
    });

    test('reads every hand-kept types file: each entry point whose published types name their exports by hand is in typeLists', () => {
      const handKept = Object.entries(importPaths).flatMap(([entry, path]) => {
        const types = path && typesOf(path);
        // Generated rollups and export * pass every report name through.
        if (
          !types ||
          /^\.\/(dist|lib)\//.test(types.declared) ||
          /^export \*/m.test(readFileSync(types.file, 'utf8'))
        ) {
          return [];
        }
        return [[entry, relative(packagesFolder, types.file).replaceAll(sep, '/')]];
      });
      expect(Object.fromEntries(handKept)).toEqual(
        Object.fromEntries(Object.entries(typeLists).map(([entry, { file }]) => [entry, file]))
      );
    });

    test('covers every trimmed rollup: each API Extractor config with a beta-trimmed rollup is in betaTrimmed', () => {
      const configs = ['qwik/src', 'qwik-router/src', 'qwik-vite'].flatMap((folder) =>
        readdirSync(join(packagesFolder, folder), { recursive: true, encoding: 'utf8' })
          .filter((file) => file.endsWith('api-extractor.json') && !file.includes('node_modules'))
          .map((file) => JSON.parse(readFileSync(join(packagesFolder, folder, file), 'utf8')))
      );
      const trimmed = (rollup: string) =>
        configs
          .filter((config) => config.dtsRollup?.[rollup])
          .map((config) => config.apiReport?.reportFileName);
      expect(trimmed('betaTrimmedFilePath')).toEqual([...betaTrimmed]);
      // A public-trimmed rollup would also drop @beta declarations.
      expect(trimmed('publicTrimmedFilePath')).toEqual([]);
    });
  });
});
