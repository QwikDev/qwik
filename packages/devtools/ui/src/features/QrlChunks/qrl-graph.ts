import { historyKey } from './qrl-history';
import { groupQrlChunks, type QrlRow } from './qrl-chunks';

export interface GraphFocus {
  kind: 'source' | 'chunk';
  name: string;
}

interface GraphOptions {
  development?: boolean;
  score?: (row: QrlRow & { key: string }) => number | undefined;
  query?: string;
  sharedOnly?: boolean;
  bySize?: boolean;
  focus?: GraphFocus;
}

interface GraphNode {
  name: string;
  start: number;
  span: number;
  size?: number;
  shared?: boolean;
}

// Place each node at the midpoint of its allocated rows.
function layout(links: QrlRow[], kind: GraphFocus['kind'], shared: Set<string>) {
  const nodes = new Map<string, GraphNode>();
  for (const [index, row] of links.entries()) {
    const name = row[kind];
    let node = nodes.get(name);
    if (!node) {
      node = { name, start: 0, span: 0 };
      if (kind === 'chunk') {
        node.size = row.size;
        node.shared = shared.has(name);
      }
      nodes.set(name, node);
    }
    node.start += index;
    node.span++;
  }
  // Order by mean link position to reduce crossings.
  const ordered = [...nodes.values()].sort((a, b) => a.start / a.span - b.start / b.span);
  let start = 0;
  for (const node of ordered) {
    node.start = start;
    start += node.span;
  }
  return { ordered, nodes };
}

export function buildQrlGraph(rows: QrlRow[], options: GraphOptions = {}) {
  const { focus, sharedOnly, bySize } = options;
  const query = options.query?.trim().toLowerCase();
  const groups = groupQrlChunks(rows);
  const firstSource = new Map<string, number>();
  const shared = new Set<string>();
  const external = (source: string) => Number(/^\.\.[/\\]/.test(source));
  groups.sort((a, b) => external(a.source) - external(b.source));
  for (const [index, { chunks }] of groups.entries()) {
    for (const { chunk } of chunks) {
      if (firstSource.has(chunk)) {
        shared.add(chunk);
      } else {
        firstSource.set(chunk, index);
      }
    }
  }

  // Keep sources that share an output near each other.
  const clusters = groups.map(({ source, chunks }, index) => {
    let order = index;
    for (const { chunk } of chunks) {
      order = Math.min(order, firstSource.get(chunk)!);
    }
    if (!focus && !bySize) {
      const direction = (chunk: string) =>
        !shared.has(chunk) ? 0 : firstSource.get(chunk) === index ? 1 : -1;
      chunks.sort((a, b) => direction(a.chunk) - direction(b.chunk));
    }
    return { source, chunks, order };
  });
  clusters.sort((a, b) => a.order - b.order);
  const edges: (QrlRow & { count: number })[] = [];
  let total = 0;
  for (const { source, chunks } of clusters) {
    for (const { chunk, size, symbols } of chunks) {
      if (focus) {
        if ((focus.kind === 'source' ? source : chunk) !== focus.name) {
          continue;
        }
        for (const symbol of symbols) {
          edges.push({ source, chunk, size, ...symbol, count: 1 });
        }
        total += symbols.length;
        continue;
      }
      if (sharedOnly && !shared.has(chunk)) {
        continue;
      }
      const matches =
        !query || source.toLowerCase().includes(query) || chunk.toLowerCase().includes(query)
          ? symbols
          : symbols.filter(
              ({ symbol, context }) =>
                symbol.toLowerCase().includes(query) || context?.toLowerCase().includes(query)
            );
      if (matches.length) {
        if (options.development) {
          for (const match of matches) {
            edges.push({ source, chunk, size, ...match, count: 1 });
          }
        } else {
          edges.push({ source, chunk, size, ...matches[0], count: matches.length });
        }
        total += matches.length;
      }
    }
  }

  const links = edges.map((edge) => ({ ...edge, key: historyKey(edge) }));
  const score = options.score;
  if (score) {
    const scores = new Map(links.map((link) => [link.key, score(link) ?? -1]));
    links.sort((a, b) => scores.get(b.key)! - scores.get(a.key)!);
  } else if (bySize && !focus) {
    links.sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || a.chunk.localeCompare(b.chunk));
  }
  const sources = layout(links, 'source', shared);
  const chunks = layout(links, 'chunk', shared);
  return {
    sources: sources.ordered,
    chunks: chunks.ordered,
    total,
    shared: chunks.ordered.filter((node) => node.shared).length,
    links: links.map((link) => ({
      ...link,
      from: sources.nodes.get(link.source)!,
      to: chunks.nodes.get(link.chunk)!,
    })),
  };
}
