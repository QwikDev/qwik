import { expect, test } from 'vitest';
import { groupQrlChunks, readQrlChunks } from './qrl-chunks';

test('links a source symbol to its output chunk and size', () => {
  expect(
    readQrlChunks(
      JSON.stringify({
        mapping: { add: 'cart.js', internal: 'core.js' },
        symbols: { add: { origin: 'src/cart.tsx', ctxName: 'onClick$' } },
        bundles: { 'cart.js': { size: 1234 } },
      })
    )
  ).toEqual([
    { source: 'src/cart.tsx', symbol: 'add', context: 'onClick$', chunk: 'cart.js', size: 1234 },
  ]);
});

test('rejects JSON without a Qwik manifest structure', () => {
  expect(() => readQrlChunks('{"mapping": []}')).toThrow();
});

test('skips unmapped symbols and invalid chunk sizes while keeping zero-length chunks', () => {
  const rows = readQrlChunks(
    JSON.stringify({
      mapping: {
        valid: 'empty.js',
        noSource: 'empty.js',
        missing: 'unknown.js',
        invalid: 'bad.js',
      },
      symbols: {
        valid: { origin: 'cart.tsx' },
        missing: { origin: 'cart.tsx' },
        invalid: { origin: 'cart.tsx' },
      },
      bundles: { 'empty.js': { size: 0 }, 'bad.js': { size: -1 } },
    })
  );
  expect(rows).toEqual([{ source: 'cart.tsx', symbol: 'valid', chunk: 'empty.js', size: 0 }]);
});

test('groups each source file and shows a shared chunk once per file', () => {
  expect(
    groupQrlChunks([
      { source: 'cart.tsx', symbol: 'add', chunk: 'shared.js', size: 100 },
      { source: 'header.tsx', symbol: 'open', chunk: 'shared.js', size: 100 },
      { source: 'cart.tsx', symbol: 'remove', chunk: 'shared.js', size: 100 },
      { source: 'cart.tsx', symbol: 'render', chunk: 'cart.js', size: 40 },
    ])
  ).toEqual([
    {
      source: 'cart.tsx',
      chunks: [
        { chunk: 'shared.js', size: 100, symbols: [{ symbol: 'add' }, { symbol: 'remove' }] },
        { chunk: 'cart.js', size: 40, symbols: [{ symbol: 'render' }] },
      ],
    },
    {
      source: 'header.tsx',
      chunks: [{ chunk: 'shared.js', size: 100, symbols: [{ symbol: 'open' }] }],
    },
  ]);
});
