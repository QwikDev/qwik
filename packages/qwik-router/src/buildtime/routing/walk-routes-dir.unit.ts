import fs from 'node:fs';
import { afterEach, assert, test, vi } from 'vitest';
import { parseDirName, walkRoutes } from './walk-routes-dir';

afterEach(() => {
  vi.restoreAllMocks();
});

test('route files are ordered by name, not by readdir or stat completion order', async () => {
  const unsortedNames = ['layout.tsx', 'index.tsx', '404.tsx'];
  // Stat completion order differs from readdir order too, so neither can leak into the trie.
  const statDelayMs: Record<string, number> = { 'layout.tsx': 20, 'index.tsx': 1, '404.tsx': 40 };

  vi.spyOn(fs.promises, 'readdir').mockResolvedValue(unsortedNames as any);
  vi.spyOn(fs.promises, 'stat').mockImplementation(async (itemPath) => {
    const name = String(itemPath).split('/').pop()!;
    await new Promise((resolve) => setTimeout(resolve, statDelayMs[name]));
    return { isDirectory: () => false } as fs.Stats;
  });

  const root = await walkRoutes('/app/src/routes');

  assert.deepEqual(
    root._files.map((file) => file.fileName),
    ['404.tsx', 'index.tsx', 'layout.tsx']
  );
});

test('mixed-case static directories keep their original spelling on the trie node', async () => {
  vi.spyOn(fs.promises, 'readdir').mockImplementation(async (dirPath) => {
    const path = String(dirPath);
    if (path.endsWith('/api')) {
      return ['AnySchema'] as any;
    }
    if (path.endsWith('/AnySchema')) {
      return ['index.tsx'] as any;
    }
    return ['api'] as any;
  });
  vi.spyOn(fs.promises, 'stat').mockImplementation(
    async (itemPath) =>
      ({
        isDirectory: () => !String(itemPath).endsWith('.tsx'),
      }) as fs.Stats
  );

  const root = await walkRoutes('/app/src/routes');
  const anySchema = root.children.get('api')!.children.get('anyschema')!;

  assert.equal(anySchema._C, 'AnySchema');
});

test('case-colliding static directories fall back to the lowercase key', async () => {
  vi.spyOn(fs.promises, 'readdir').mockImplementation(async (dirPath) => {
    const path = String(dirPath);
    if (path.endsWith('/routes')) {
      return ['Foo', 'foo'] as any;
    }
    if (path.endsWith('/Foo')) {
      return ['index.tsx'] as any;
    }
    if (path.endsWith('/foo')) {
      return ['404.tsx'] as any;
    }
    return [] as any;
  });
  vi.spyOn(fs.promises, 'stat').mockImplementation(
    async (itemPath) =>
      ({
        isDirectory: () => !String(itemPath).endsWith('.tsx'),
      }) as fs.Stats
  );

  const root = await walkRoutes('/app/src/routes');
  const child = root.children.get('foo')!;

  assert.isUndefined(child._C);
  assert.deepEqual(child._files.map((file) => file.fileName).sort(), ['404.tsx', 'index.tsx']);
});

test('param directory names may contain dashes', () => {
  assert.deepEqual(parseDirName('[user-id]'), {
    key: '_W',
    paramName: 'user-id',
    prefix: undefined,
    suffix: undefined,
  });
  assert.deepEqual(parseDirName('pre[user-id]post'), {
    key: '_V:pre:post',
    paramName: 'user-id',
    prefix: 'pre',
    suffix: 'post',
  });
  assert.deepEqual(parseDirName('[...rest-path]'), { key: '_A', paramName: 'rest-path' });
});
