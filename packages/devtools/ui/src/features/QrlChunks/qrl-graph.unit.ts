import { describe, expect, test, vi } from 'vitest';
import { indexQrlProject, selectQrlLinks, rankQrlLinks, layoutQrlGraph } from './qrl-graph';
import type { QrlRow } from './qrl-chunks';

function buildQrlGraph(rows: QrlRow[], options?: Parameters<typeof selectQrlLinks>[1]) {
  const project = indexQrlProject(rows);
  return layoutQrlGraph(selectQrlLinks(project, options), project.shared);
}

const rows = [
  { source: 'cart.tsx', symbol: 'add', context: 'onClick$', chunk: 'shared.js', size: 100 },
  { source: 'header.tsx', symbol: 'open', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'render', chunk: 'cart.js', size: 140 },
  { source: 'cart.tsx', symbol: 'remove', chunk: 'shared.js', size: 100 },
];

describe('QRL project graph', () => {
  test('keeps a development module without a synthetic size', () => {
    const graph = buildQrlGraph([
      { source: 'cart.tsx', symbol: 'Cart_click', chunk: 'cart.tsx_Cart_click.js' },
    ]);
    expect(graph.chunks[0].size).toBeUndefined();
    expect(graph.shared).toBe(0);
    expect(graph.total).toBe(1);
  });
  test('combines multiple symbols in a single path and counts each output once', () => {
    const graph = buildQrlGraph(rows);
    expect(graph.sources.map((node) => node.name)).toEqual(['cart.tsx', 'header.tsx']);
    expect(graph.chunks).toHaveLength(2);
    expect(graph.chunks.find((node) => node.name === 'shared.js')).toMatchObject({
      shared: true,
      size: 100,
      span: 2,
    });
    expect(graph.links).toHaveLength(3);
    expect(graph.links.map((link) => link.count).sort()).toEqual([1, 1, 2]);
    expect(graph.total).toBe(4);
    expect(graph.shared).toBe(1);
    expect(buildQrlGraph(rows.filter((row) => row.source === 'cart.tsx')).shared).toBe(0);
  });

  test('searches file names, QRLs and contexts, keeping project-wide sharing', () => {
    for (const query of ['  CART.tsx ', 'SHARED.js', 'onClick$', 'AdD']) {
      const graph = buildQrlGraph(rows, { query, sharedOnly: true });
      expect(graph.chunks.map((node) => node.name)).toEqual(['shared.js']);
      expect(graph.shared).toBe(1);
    }
    expect(buildQrlGraph(rows, { query: 'open' }).total).toBe(1);
    expect(buildQrlGraph(rows, { query: 'missing' }).links).toHaveLength(0);
  });

  test('sorts chunks by size without modifying the input', () => {
    const { chunks } = buildQrlGraph(rows, { bySize: true });
    expect(chunks.map((chunk) => chunk.name)).toEqual(['cart.js', 'shared.js']);
    expect(rows[0].chunk).toBe('shared.js');
  });

  test('keeps paths to a shared chunk together across source files', () => {
    const { links } = buildQrlGraph([
      ...rows,
      { source: 'checkout.tsx', symbol: 'buy', chunk: 'checkout.js', size: 60 },
      { source: 'badge.tsx', symbol: 'badge', chunk: 'shared.js', size: 100 },
    ]);
    expect(links.map((link) => link.chunk)).toEqual([
      'cart.js',
      'shared.js',
      'shared.js',
      'shared.js',
      'checkout.js',
    ]);
    for (const [index, { from, to }] of links.entries()) {
      for (const node of [from, to]) {
        expect(index).toBeGreaterThanOrEqual(node.start);
        expect(index).toBeLessThan(node.start + node.span);
      }
    }
  });

  test('keeps same-named files in different folders distinct', () => {
    const { sources, shared } = buildQrlGraph([
      { ...rows[0], source: 'shop/index.tsx' },
      { ...rows[1], source: 'admin/index.tsx' },
    ]);
    expect(sources).toHaveLength(2);
    expect(shared).toBe(1);
  });

  test('shows every QRL for a focused chunk even after filtering', () => {
    const graph = buildQrlGraph(rows, {
      query: 'add',
      focus: { kind: 'chunk', name: 'shared.js' },
    });
    expect(graph.links.map((link) => link.symbol)).toEqual(['add', 'remove', 'open']);
    expect(graph.chunks[0].span).toBe(3);
  });
});

test('keeps each development QRL separate, ranking measured rows above unmeasured ones', () => {
  const links = selectQrlLinks(indexQrlProject(rows), { development: true });
  const ranked = rankQrlLinks(links, (row) =>
    row.symbol === 'remove' ? 7 : row.symbol === 'open' ? 0 : undefined
  );
  expect(ranked.map((row) => row.symbol)).toEqual(['remove', 'open', 'render', 'add']);
  expect(ranked.every((row) => row.count === 1)).toBe(true);
  expect(buildQrlGraph(rows, { development: true, query: 'cart.tsx' }).links).toHaveLength(3);
});

test('scores each QRL once per sort and keeps duplicate symbol identities separate', () => {
  const score = vi.fn(() => 1);
  const project = indexQrlProject([...rows, { ...rows[0], source: 'other.tsx' }]);
  const ranked = rankQrlLinks(selectQrlLinks(project, { development: true }), score);
  expect(score).toHaveBeenCalledTimes(5);
  expect(new Set(ranked.map((link) => link.key)).size).toBe(5);
});

test('retains filtered rows and layout order across timing updates until a rank changes', () => {
  const project = indexQrlProject(rows);
  const links = selectQrlLinks(project, { development: true, query: 'cart.tsx' });
  const first = rankQrlLinks(links, (row) => (row.symbol === 'remove' ? 3 : 1));
  const same = rankQrlLinks(links, (row) => (row.symbol === 'remove' ? 4 : 1), first);
  expect(same).toBe(first);
  const changed = rankQrlLinks(links, (row) => (row.symbol === 'add' ? 5 : 1), same);
  expect(changed[0].symbol).toBe('add');
  expect(changed).not.toBe(same);
  expect(links.map((link) => link.symbol)).toEqual(['render', 'add', 'remove']);
  const next = selectQrlLinks(project, { development: true, query: 'open' });
  expect(rankQrlLinks(next, () => 1, changed)).toEqual(next);
});
