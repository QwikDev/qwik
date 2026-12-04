import { describe, expect, test } from 'vitest';
import { importPaths, type ApiDeclaration } from './api-report';
import { getApiSymbol, searchApi, type ApiSnapshot } from './api-surface';

const declaration = (
  name: string,
  text: string,
  entry = 'qwik.core',
  importPath: string | null = importPaths[entry]
): ApiDeclaration => ({ entry, name, text, ...(importPath ? { importPath } : {}) });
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
      'qwik-router.runtime'
    ),
    declaration('_Container', '// @internal\nexport interface _Container {}'),
    declaration('ClientContainer', '// @public\nexport interface ClientContainer {}'),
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
      'setupServiceWorker',
      '// @public @deprecated (undocumented)\nexport const setupServiceWorker: () => void;',
      'qwik-router.service-worker'
    ),
    declaration('worker$', '// @public\nexport const worker$: <T>(fn: T) => T;', 'qwik.worker'),
    declaration(
      'StreamingOptions',
      '// @public (undocumented)\nexport interface StreamingOptions {}',
      'qwik.testing'
    ),
    declaration(
      'StreamingOptions',
      '// @public (undocumented)\nexport interface StreamingOptions {}',
      'qwik.server',
      null
    ),
    declaration(
      'ActionStore',
      '// @public (undocumented)\nexport interface ActionStore<RETURN, INPUT> {}',
      'qwik-router.runtime'
    ),
    declaration('useStore', '// @public\nexport const useStore: <STATE>(initial: STATE) => STATE;'),
  ],
};
const names = (query: string, limit = 10) =>
  searchApi(snapshot, query, limit).results.map((declaration) => declaration.name);

describe('searchApi', () => {
  test('ranks an exact name first: useSignal comes before useSignalEffect', () => {
    expect(searchApi(snapshot, 'useSignal', 10)).toEqual({
      version: '2.0.0-test',
      results: [
        { ...snapshot.declarations[1], supported: true },
        { ...snapshot.declarations[0], supported: true },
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
      'qwik.serializer'
    );
    expect(
      searchApi({ ...snapshot, declarations: [serializer] }, 'SerializerOptions', 10).results
    ).toEqual([{ ...serializer, supported: false }]);
  });

  test('ranks the exact case first: qrl gives the qrl function before the QRL type, and QRL the reverse', () => {
    expect(names('qrl')).toEqual(['qrl', 'QRL', 'PropFunction']);
    expect(names('QRL')).toEqual(['QRL', 'qrl', 'PropFunction']);
  });

  test('ranks a supported declaration above an @internal one: container gives ClientContainer before _Container', () => {
    expect(names('container')).toEqual(['ClientContainer', '_Container']);
  });

  test('ranks a declaration only @qwik.dev/core/internal exports below a supported one: prop gives PropsOf before PropFunction', () => {
    expect(names('prop')).toEqual(['PropsOf', 'PropFunction']);
  });

  test('ranks a declaration no entry point exports below a supported one: worker gives worker$ before setupServiceWorker', () => {
    expect(names('worker')).toEqual(['worker$', 'setupServiceWorker']);
  });

  test('ranks a server type above its testing copy: StreamingOptions gives the qwik.server declaration first', () => {
    expect(searchApi(snapshot, 'StreamingOptions', 10).results.map(({ entry }) => entry)).toEqual([
      'qwik.server',
      'qwik.testing',
    ]);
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

  test('rejects an unknown name: nope throws and points to search_api', () => {
    expect(() => getApiSymbol(snapshot, 'nope')).toThrow(
      'Unknown API symbol: nope. Use search_api to find one.'
    );
  });
});
