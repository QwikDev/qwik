import { build } from 'esbuild';
import { isBuiltin } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { eslintExternals } from '../../scripts/eslint.ts';
import pkg from './package.json';

const packageName = (specifier: string) =>
  specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');

describe('eslint-plugin-qwik package.json', () => {
  test('declares every package the built plugin requires: typescript is a peer dependency', async () => {
    const { metafile } = await build({
      entryPoints: [fileURLToPath(new URL('./index.ts', import.meta.url))],
      bundle: true,
      platform: 'node',
      write: false,
      metafile: true,
      logLevel: 'silent',
      external: eslintExternals,
    });
    const required = new Set(
      Object.values(metafile.outputs)
        .flatMap((output) => output.imports)
        .filter(({ external, path }) => external && !isBuiltin(path))
        .map(({ path }) => packageName(path))
    );
    const declared = new Set(Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }));

    expect([...required].filter((name) => !declared.has(name))).toEqual([]);
  });
});
