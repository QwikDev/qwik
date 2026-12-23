import * as assert from 'uvu/assert';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as baseTest } from 'vitest';
import { matchRouteTree } from '../runtime/src/routing';
import type { RouteData } from '../runtime/src/types';
import { parseRoutesDir } from './build';
import { createBuildContext } from './context';
import { getGroups, isGroupKey } from './routing/walk-routes-dir';
import type { BuildTrieNode, RewriteRule } from './types';
import { testAppSuite } from '../utils/test-suite';

const test = testAppSuite('Build Declared Rewrites', {
  rewriteRoutes: [{ source: '/אומנים/[id]/אקורדים/', destination: '/docs/chords/[id]/' }],
});

test('a rule points its source at the destination page, binding the literal to its param', ({
  ctx,
}) => {
  const source = ctx.routeTrie.children.get('אומנים')?.children.get('_W')?.children.get('אקורדים');
  assert.equal(source?._G, 'docs/_W/_W');
  assert.equal(source?._X, { n: 'docs/[category]/[id]/', p: { category: 'chords' } });
});

baseTest('a destination that is not a page is a build error', async () => {
  const appDir = join(
    fileURLToPath(new URL('.', import.meta.url)),
    '../../../../e2e/qwik-e2e/apps/qwikrouter-test'
  );
  const ctx = createBuildContext(appDir, '/', {
    rewriteRoutes: [{ source: '/pretty/', destination: '/no-such-page/' }],
  });
  await expect(parseRoutesDir(ctx)).rejects.toThrow(
    'rewriteRoutes: "/pretty/" -> "/no-such-page/"'
  );
});

/**
 * Builds a routes dir with an empty page at each of `pages` (or that file, for a `.ts` path), then
 * the trie with `rules`.
 */
async function buildApp(pages: string[], rules: RewriteRule[]) {
  const appDir = mkdtempSync(join(tmpdir(), 'declared-rewrites-'));
  for (const page of pages) {
    const file = join(
      appDir,
      'src',
      'routes',
      page.endsWith('.ts') ? page : join(page, 'index.tsx')
    );
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, 'export default () => null;\n');
  }
  const ctx = createBuildContext(appDir, '/', { rewriteRoutes: rules });
  await parseRoutesDir(ctx);
  return ctx;
}

/** The runtime trie the generated routes file would hold, without the module loaders. */
function toRouteData(node: BuildTrieNode): RouteData {
  const data: RouteData = {};
  for (const k of ['_P', '_0', '_9', '_G', '_X'] as const) {
    if (node[k] !== undefined) {
      (data as any)[k] = node[k];
    }
  }
  if (node._files.some((f) => f.type === 'route')) {
    data._I = () => Promise.resolve({ default: () => null });
  }
  const groups = getGroups(node).map(toRouteData);
  for (const [key, child] of node.children) {
    if (!isGroupKey(key)) {
      (data as any)[key] = toRouteData(child);
    }
  }
  if (groups.length) {
    data._M = groups;
  }
  if (data._G) {
    data._G = '/' + data._G + '/';
  }
  return data;
}

baseTest("a literal sets the param without the route's own prefix and suffix", async () => {
  const ctx = await buildApp(
    ['files/[id].html'],
    [{ source: '/readme/', destination: '/files/readme.html/' }]
  );
  expect(ctx.routeTrie.children.get('readme')?._X).toEqual({
    n: 'files/[id].html',
    p: { id: 'readme' },
  });
  const match = matchRouteTree(toRouteData(ctx.routeTrie), '/readme/');
  expect(match.params).toEqual({ id: 'readme' });
  expect(match.rewritten).toBe('/files/readme.html/');
});

baseTest('a literal fits the prefix and suffix in any case, as in route matching', async () => {
  const ctx = await buildApp(
    ['files/Doc-[id].html'],
    [{ source: '/readme/', destination: '/files/doc-README.HTML/' }]
  );
  const match = matchRouteTree(toRouteData(ctx.routeTrie), '/readme/');
  expect(match.params).toEqual({ id: 'README' });
});

baseTest('a source param can have another name than a route that shares its path', async () => {
  const ctx = await buildApp(
    ['artists/[id]', 'artist-page/[view]/[name]'],
    [{ source: '/artists/[name]/chords/', destination: '/artist-page/chords/[name]/' }]
  );
  const routes = toRouteData(ctx.routeTrie);
  const rewritten = matchRouteTree(routes, '/artists/queen/chords/');
  expect(rewritten.params).toEqual({ name: 'queen', view: 'chords' });
  expect(rewritten.rewritten).toBe('/artist-page/chords/queen/');
  const own = matchRouteTree(routes, '/artists/7/');
  expect(own.params).toEqual({ id: '7' });
  expect(own.rewritten).toBeUndefined();
});

baseTest('a source that has a page inside a (group) is a build error', async () => {
  await expect(
    buildApp(['(shop)/cart', 'checkout'], [{ source: '/cart/', destination: '/checkout/' }])
  ).rejects.toThrow('the source already has a page');
});

baseTest('a param name that repeats on the source path is a build error', async () => {
  await expect(
    buildApp(
      ['t/[id]', 'pair/[slug]/[id]'],
      [{ source: '/t/[slug]/[id]/', destination: '/pair/[slug]/[id]/' }]
    )
  ).rejects.toThrow('rename a route folder');
  await expect(
    buildApp(['pair/[x]/[y]'], [{ source: '/a/[x]/[x]/', destination: '/pair/[x]/b/' }])
  ).rejects.toThrow('a param name repeats in the source');
});

baseTest('an endpoint destination is a build error', async () => {
  await expect(
    buildApp(['api/index.ts'], [{ source: '/data/', destination: '/api/' }])
  ).rejects.toThrow('the destination is not a page route');
});

baseTest('a source under a (group) folder joins it, so its pages still match', async () => {
  const ctx = await buildApp(
    ['(shop)/items/[id]', 'item-page/[tab]/[id]'],
    [{ source: '/items/[id]/reviews/', destination: '/item-page/reviews/[id]/' }]
  );
  expect(ctx.routeTrie.children.has('items')).toBe(false);
  const routes = toRouteData(ctx.routeTrie);
  expect(matchRouteTree(routes, '/items/5/').notFound).toBe(false);
  expect(matchRouteTree(routes, '/items/5/reviews/').rewritten).toBe('/item-page/reviews/5/');
});

baseTest('a path that several (group) folders share is searched in all of them', async () => {
  const pages = ['(a)/catalog/one', '(b)/catalog/two', '(b)/catalog/[id]/specs', 'target'];
  await expect(
    buildApp(pages, [{ source: '/catalog/two/', destination: '/target/' }])
  ).rejects.toThrow('the source already has a page');

  const ctx = await buildApp(pages, [
    { source: '/alias/', destination: '/catalog/two/' },
    { source: '/specs/[id]/', destination: '/catalog/[id]/specs/' },
    { source: '/one-specs/', destination: '/catalog/one/specs/' },
  ]);
  const routes = toRouteData(ctx.routeTrie);
  expect(matchRouteTree(routes, '/alias/').rewritten).toBe('/catalog/two/');
  expect(matchRouteTree(routes, '/specs/7/').rewritten).toBe('/catalog/7/specs/');
  // `(a)/catalog/one` has no `specs`, so `one` is the param's value.
  expect(matchRouteTree(routes, '/one-specs/').params).toEqual({ id: 'one' });
});

baseTest('a destination that another group answers first is a build error', async () => {
  await expect(
    buildApp(
      ['(a)/items/[id]', '(b)/items/[name]'],
      [{ source: '/i/[name]/', destination: '/items/[name]/' }]
    )
  ).rejects.toThrow('another route comes first');
  // The generated routes sort groups by locale: `(a)` before `(Z)`.
  await expect(
    buildApp(
      ['(Z)/items/[id]', '(a)/items/[name]'],
      [{ source: '/i/[id]/', destination: '/items/[id]/' }]
    )
  ).rejects.toThrow('another route comes first');
  // Also when it is a later rule's source that comes first.
  await expect(
    buildApp(
      ['(a)/items/[kind].json/details', '(b)/items/[id].html', 'target'],
      [
        { source: '/alias/', destination: '/items/readme.html/' },
        { source: '/items/[kind].json/', destination: '/target/' },
      ]
    )
  ).rejects.toThrow('"/alias/" -> "/items/readme.html/": another route comes first');
});
