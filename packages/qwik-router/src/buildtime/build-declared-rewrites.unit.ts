import * as assert from 'uvu/assert';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as baseTest } from 'vitest';
import { parseRoutesDir } from './build';
import { createBuildContext } from './context';
import { testAppSuite } from '../utils/test-suite';

const test = testAppSuite('Build Declared Rewrites', {
  rewriteRoutes: [{ source: '/אומנים/[id]/אקורדים/', destination: '/docs/chords/[id]/' }],
});

test('a rule points its source at the destination page, binding the literal to its param', ({
  ctx,
}) => {
  const source = ctx.routeTrie.children.get('אומנים')?.children.get('_W')?.children.get('אקורדים');
  assert.equal(source?._G, 'docs/_W/_W');
  assert.equal(source?._X, ['docs/[category]/[id]/', 'category', 'chords']);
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
