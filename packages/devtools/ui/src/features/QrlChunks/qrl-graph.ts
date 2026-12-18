import { historyKey } from './qrl-history';
import { groupQrlChunks, type QrlRow } from './qrl-chunks';

export interface GraphFocus {
  kind: 'source' | 'chunk';
  name: string;
}

interface GraphOptions {
  development?: boolean;
  query?: string;
  sharedOnly?: boolean;
  bySize?: boolean;
  focus?: GraphFocus;
}

interface GraphLink extends QrlRow {
  key: string;
  count: number;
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

/** Only a new set of compiled rows changes the project-wide sharing and grouping. */
export function indexQrlProject(rows: QrlRow[]) {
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
    const direction = (chunk: string) =>
      !shared.has(chunk) ? 0 : firstSource.get(chunk) === index ? 1 : -1;
    const ordered = shared.size
      ? chunks.slice().sort((a, b) => direction(a.chunk) - direction(b.chunk))
      : chunks;
    return { source, chunks, ordered, order };
  });
  clusters.sort((a, b) => a.order - b.order);
  return { clusters, shared };
}

export function selectQrlLinks(
  { clusters, shared }: ReturnType<typeof indexQrlProject>,
  { query, focus, sharedOnly, bySize, development }: GraphOptions = {}
) {
  const search = query?.trim().toLowerCase();
  const grouped = !focus && !development;
  const links: GraphLink[] = [];
  for (const { source, chunks, ordered } of clusters) {
    if (focus?.kind === 'source' && source !== focus.name) {
      continue;
    }
    for (const { chunk, size, symbols } of focus ? chunks : ordered) {
      // Focusing a node reveals all of its edges, even when the overview is filtered.
      if (focus?.kind === 'chunk' && chunk !== focus.name) {
        continue;
      }
      if (!focus && sharedOnly && !shared.has(chunk)) {
        continue;
      }
      const matches =
        focus ||
        !search ||
        source.toLowerCase().includes(search) ||
        chunk.toLowerCase().includes(search)
          ? symbols
          : symbols.filter(
              ({ symbol, context }) =>
                symbol.toLowerCase().includes(search) || context?.toLowerCase().includes(search)
            );
      for (const { symbol, context } of matches) {
        const row = { source, chunk, size, symbol, context };
        links.push({ ...row, key: historyKey(row), count: grouped ? matches.length : 1 });
        if (grouped) {
          break;
        }
      }
    }
  }
  if (bySize && !focus) {
    links.sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || a.chunk.localeCompare(b.chunk));
  }
  return links;
}

/** Keep the same layout when timings change without moving a link. */
export function rankQrlLinks(
  links: GraphLink[],
  score: (row: GraphLink) => number | undefined,
  previous?: GraphLink[]
) {
  const ranked = links.map((link) => ({ link, score: score(link) ?? -1 }));
  ranked.sort((a, b) => b.score - a.score);
  if (
    previous?.length === ranked.length &&
    ranked.every(({ link }, index) => link === previous[index])
  ) {
    return previous;
  }
  return ranked.map(({ link }) => link);
}

export function layoutQrlGraph(links: GraphLink[], shared: Set<string>) {
  const sources = layout(links, 'source', shared);
  const chunks = layout(links, 'chunk', shared);
  return {
    sources: sources.ordered,
    chunks: chunks.ordered,
    total: links.reduce((total, link) => total + link.count, 0),
    shared: chunks.ordered.filter((node) => node.shared).length,
    links: links.map((link) => ({
      ...link,
      from: sources.nodes.get(link.source)!,
      to: chunks.nodes.get(link.chunk)!,
    })),
  };
}
