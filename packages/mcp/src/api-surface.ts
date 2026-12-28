import type { ApiDeclaration } from './api-report';
import { snapshotLoader } from './snapshot';

export interface ApiSnapshot {
  version: string;
  declarations: ApiDeclaration[];
}

type ApiResult = ApiDeclaration & { supported: boolean };

export const loadApi = snapshotLoader<ApiSnapshot>('api.json');

/** Members carry indented tags; only the declaration's own tag counts. */
const deprecatedTag = /^\/\/.*@deprecated\b/m;
/** Not deprecated, and imported from outside /internal. */
const isSupported = ({ text, importPath }: ApiDeclaration) =>
  !deprecatedTag.test(text) && !importPath.includes('/internal');
const withSupport = (declaration: ApiDeclaration): ApiResult => ({
  ...declaration,
  supported: isSupported(declaration),
});
/** Bounds each search result; get_api returns the full text. */
const searchTextLimit = 600;

export function searchApi(
  api: ApiSnapshot,
  query: string,
  limit: number
): { version: string; results: (ApiResult & { truncated: boolean })[] } {
  const terms: string[] = query.match(/[\p{L}\p{N}_$]+/gu) ?? [];
  if (!terms.length) {
    return { version: api.version, results: [] };
  }
  const lowerTerms = terms.map((term) => term.toLowerCase());
  const outsideTesting = new Set(
    api.declarations.flatMap(({ entry, name }) => (entry === 'qwik.testing' ? [] : [name]))
  );
  const matches = api.declarations.flatMap((declaration) => {
    const name = declaration.name.toLowerCase();
    const searchable = `${name}\n${declaration.entry}\n${declaration.text}`.toLowerCase();
    if (!lowerTerms.every((term) => searchable.includes(term))) {
      return [];
    }
    // Compared in order, lowest first.
    const ranks = [
      terms.includes(declaration.name) ? 0 : 1,
      lowerTerms.includes(name) ? 0 : 1,
      // The testing entry point repeats some server types.
      declaration.entry === 'qwik.testing' && outsideTesting.has(declaration.name) ? 1 : 0,
      // A deprecated alias or an /internal import can break in any release.
      isSupported(declaration) ? 0 : 1,
      -lowerTerms.filter((term) => name.includes(term)).length,
      // Common hooks have short names.
      name.length,
    ];
    return [{ declaration, ranks }];
  });
  matches.sort(
    (left, right) =>
      left.ranks.reduce((order, rank, index) => order || rank - right.ranks[index], 0) ||
      left.declaration.name.localeCompare(right.declaration.name, 'en')
  );
  return {
    version: api.version,
    results: matches.slice(0, limit).map(({ declaration }) => {
      const { text } = declaration;
      if (text.length <= searchTextLimit) {
        return { ...withSupport(declaration), truncated: false };
      }
      const lineEnd = text.lastIndexOf('\n', searchTextLimit);
      return {
        ...withSupport(declaration),
        text: text.slice(0, lineEnd > 0 ? lineEnd : searchTextLimit),
        truncated: true,
      };
    }),
  };
}

export function getApiSymbol(
  api: ApiSnapshot,
  name: string
): { version: string; name: string; declarations: ApiResult[] } {
  const declarations = api.declarations.filter((declaration) => declaration.name === name);
  if (!declarations.length) {
    throw new Error(`Unknown API symbol: ${name}. Use search_api to find one.`);
  }
  return { version: api.version, name, declarations: declarations.map(withSupport) };
}
