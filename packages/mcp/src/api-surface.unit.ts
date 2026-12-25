import { describe, expect, test } from 'vitest';
import type { ApiDeclaration } from './api-report';
import { getApiSymbol, searchApi, type ApiSnapshot } from './api-surface';

const declaration = (
  name: string,
  text: string,
  entry = 'qwik.core',
  importPath = '@qwik.dev/core'
): ApiDeclaration => ({ entry, name, text, importPath });
const snapshot: ApiSnapshot = {
  version: '2.0.0-test',
  declarations: [
    declaration('useSignalEffect', '// @public\nexport function useSignalEffect(): void;'),
    declaration('useSignal', '// @public\nexport const useSignal: UseSignal;'),
    declaration('useServerData', '// @public\nexport function useServerData<T>(key: string): T;'),
    declaration(
      'useServerData',
      '// @public\nexport function useServerData<T, B = T>(key: string, defaultValue: B): T | B;'
    ),
    declaration(
      'routeLoader$',
      '// @public\nexport const routeLoader$: LoaderConstructor;',
      'qwik-router.runtime',
      '@qwik.dev/router'
    ),
    declaration(
      'qrl',
      '// @public\nexport const qrl: <T>(chunk: string, symbol: string) => QRL<T>;'
    ),
    declaration('QRL', '// @public\nexport type QRL<TYPE = unknown> = {};'),
    declaration(
      'PropFunction',
      '// @public\nexport type PropFunction<T> = QRL<T>;',
      'qwik.core',
      '@qwik.dev/core/internal'
    ),
    declaration('PropsOf', '// @public\nexport type PropsOf<COMP> = {};'),
    declaration(
      'createComputed$',
      '// @public\nexport const createComputed$: <T>(compute: () => T) => ComputedSignal<T>;'
    ),
    declaration(
      'StreamingOptions',
      '// @public (undocumented)\nexport interface StreamingOptions {}',
      'qwik.testing',
      '@qwik.dev/core/testing'
    ),
    declaration(
      'StreamingOptions',
      '// @public (undocumented)\nexport interface StreamingOptions {}',
      'qwik.server',
      '@qwik.dev/core/server'
    ),
    declaration(
      'ActionStore',
      '// @public (undocumented)\nexport interface ActionStore<RETURN, INPUT> {}',
      'qwik-router.runtime',
      '@qwik.dev/router'
    ),
    declaration('useStore', '// @public\nexport const useStore: <STATE>(initial: STATE) => STATE;'),
  ],
};
const names = (query: string, limit = 10) =>
  searchApi(snapshot, query, limit).results.map((declaration) => declaration.name);
const longInterface = declaration(
  'QwikIntrinsicElements',
  `// @public\nexport interface QwikIntrinsicElements {\n${Array.from(
    { length: 40 },
    (_, index) => `    element${index}: HTMLAttributes;`
  ).join('\n')}\n}`
);

describe('searchApi', () => {
  test('ranks an exact name first: useSignal comes before useSignalEffect', () => {
    expect(searchApi(snapshot, 'useSignal', 10)).toEqual({
      version: '2.0.0-test',
      results: [
        { ...snapshot.declarations[1], supported: true, truncated: false },
        { ...snapshot.declarations[0], supported: true, truncated: false },
      ],
    });
  });

  test('marks a name only @qwik.dev/core/internal exports unsupported: PropFunction gives supported false, PropsOf true', () => {
    expect(
      searchApi(snapshot, 'prop', 10).results.map(({ name, supported }) => [name, supported])
    ).toEqual([
      ['PropsOf', true],
      ['PropFunction', false],
    ]);
  });

  test('marks a name an /internal entry point exports unsupported: a public qwik.serializer type gives supported false', () => {
    const serializer = declaration(
      'SerializerOptions',
      '// @public\nexport interface SerializerOptions {}',
      'qwik.serializer',
      '@qwik.dev/core/internal/serializer'
    );
    expect(
      searchApi({ ...snapshot, declarations: [serializer] }, 'SerializerOptions', 10).results
    ).toEqual([{ ...serializer, supported: false, truncated: false }]);
  });

  describe('a deprecated declaration', () => {
    const aliased: ApiSnapshot = {
      ...snapshot,
      declarations: [
        declaration(
          'QwikCityProvider',
          '// @public @deprecated (undocumented)\nexport const QwikCityProvider: Component<QwikRouterProps>;',
          'qwik-router.runtime',
          '@qwik.dev/router'
        ),
        declaration(
          'QwikRouterProvider',
          '// @public\nexport const QwikRouterProvider: Component<QwikRouterProps>;',
          'qwik-router.runtime',
          '@qwik.dev/router'
        ),
      ],
    };

    test('is unsupported: QwikCityProvider gives supported false', () => {
      expect(searchApi(aliased, 'QwikCityProvider', 10).results).toEqual([
        { ...aliased.declarations[0], supported: false, truncated: false },
      ]);
    });

    test('ranks below its v2 replacement: provider gives QwikRouterProvider before QwikCityProvider', () => {
      expect(searchApi(aliased, 'provider', 10).results.map(({ name }) => name)).toEqual([
        'QwikRouterProvider',
        'QwikCityProvider',
      ]);
    });

    test('follows the tag of the declaration, not of its members: ComputedSignal, whose force method is deprecated, gives supported true', () => {
      const computedSignal = declaration(
        'ComputedSignal',
        '// @public\nexport interface ComputedSignal<T> extends Signal<T> {\n    // @deprecated (undocumented)\n    force(): void;\n    invalidate(): void;\n}'
      );
      expect(
        searchApi({ ...snapshot, declarations: [computedSignal] }, 'ComputedSignal', 10).results
      ).toEqual([{ ...computedSignal, supported: true, truncated: false }]);
    });
  });

  test('cuts a long declaration at a line boundary within 600 characters and says so: a 40-member QwikIntrinsicElements gives its first members', () => {
    const [result] = searchApi(
      { ...snapshot, declarations: [longInterface] },
      'QwikIntrinsicElements',
      10
    ).results;
    expect(result).toMatchObject({ name: 'QwikIntrinsicElements', truncated: true });
    expect(result.text.length).toBeLessThanOrEqual(600);
    expect(longInterface.text.startsWith(`${result.text}\n`)).toBe(true);
    expect(result.text).toContain('element0: HTMLAttributes;');
  });

  test('ranks a server type above its testing copy: StreamingOptions gives the qwik.server declaration first', () => {
    expect(searchApi(snapshot, 'StreamingOptions', 10).results.map(({ entry }) => entry)).toEqual([
      'qwik.server',
      'qwik.testing',
    ]);
  });

  test('ranks the exact case first: qrl gives the qrl function before the QRL type, and QRL the reverse', () => {
    expect(names('qrl')).toEqual(['qrl', 'QRL', 'PropFunction']);
    expect(names('QRL')).toEqual(['QRL', 'qrl', 'PropFunction']);
  });

  test('ranks a declaration only @qwik.dev/core/internal exports below a supported one: prop gives PropsOf before PropFunction', () => {
    expect(names('prop')).toEqual(['PropsOf', 'PropFunction']);
  });

  test('ranks a name match above a signature match: signal gives useSignal before createComputed$, whose signature returns ComputedSignal', () => {
    expect(names('signal')).toEqual(['useSignal', 'useSignalEffect', 'createComputed$']);
  });

  test('prefers the shorter name among equal matches: store gives useStore before ActionStore', () => {
    expect(names('store')).toEqual(['useStore', 'ActionStore']);
  });

  test('needs every term, searching signatures and reports too: router loader finds routeLoader$', () => {
    expect(names('router loader')).toEqual(['routeLoader$']);
    expect(names('useSignal nonexistent')).toEqual([]);
  });

  test('respects the limit: useSignal with limit 1 gives useSignal', () => {
    expect(names('useSignal', 1)).toEqual(['useSignal']);
  });

  test('finds nothing for a query without words: !!! gives no results', () => {
    expect(names('!!!')).toEqual([]);
  });
});

describe('getApiSymbol', () => {
  test('returns every declaration of a name: useServerData gives both overloads', () => {
    expect(getApiSymbol(snapshot, 'useServerData')).toEqual({
      version: '2.0.0-test',
      name: 'useServerData',
      declarations: [
        { ...snapshot.declarations[2], supported: true },
        { ...snapshot.declarations[3], supported: true },
      ],
    });
  });

  test('returns the full text search_api cuts: a 40-member QwikIntrinsicElements gives all 40 members', () => {
    expect(
      getApiSymbol({ ...snapshot, declarations: [longInterface] }, 'QwikIntrinsicElements')
        .declarations
    ).toEqual([{ ...longInterface, supported: true }]);
  });

  test('rejects an unknown name: nope throws and points to search_api', () => {
    expect(() => getApiSymbol(snapshot, 'nope')).toThrow(
      'Unknown API symbol: nope. Use search_api to find one.'
    );
  });
});
