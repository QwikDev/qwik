import { expect, test } from 'vitest';
import { readQrlChunks } from './qrl-manifest';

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
    new TextEncoder().encode(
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
    )
  );
  expect(rows).toEqual([{ source: 'cart.tsx', symbol: 'valid', chunk: 'empty.js', size: 0 }]);
});
