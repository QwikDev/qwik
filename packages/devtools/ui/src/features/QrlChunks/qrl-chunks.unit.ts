import { expect, test } from 'vitest';
import { groupQrlChunks } from './qrl-chunks';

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
