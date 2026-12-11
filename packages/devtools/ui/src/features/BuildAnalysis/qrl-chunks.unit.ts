import { expect, test } from 'vitest';
import { readQrlChunks } from './qrl-chunks';

test('links a source symbol to its output chunk and size', () => {
  expect(
    readQrlChunks(
      JSON.stringify({
        mapping: { add: 'cart.js', internal: 'core.js' },
        symbols: { add: { origin: 'src/cart.tsx' } },
        bundles: { 'cart.js': { size: 1234 } },
      })
    )
  ).toEqual([{ source: 'src/cart.tsx', symbol: 'add', chunk: 'cart.js', size: 1234 }]);
});

test('rejects JSON without a Qwik manifest structure', () => {
  expect(() => readQrlChunks('{"mapping": []}')).toThrow();
});
