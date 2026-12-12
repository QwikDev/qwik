import type { QrlRow } from '@qwik.dev/devtools/kit';

export type { QrlChunk, QrlRow } from '@qwik.dev/devtools/kit';

export function groupQrlChunks(rows: QrlRow[]) {
  type SymbolInfo = Pick<QrlRow, 'symbol' | 'context'>;
  const sources = new Map<
    string,
    Map<string, { chunk: string; size?: number; symbols: SymbolInfo[] }>
  >();
  for (const { source, chunk, size, symbol, context } of rows) {
    let chunks = sources.get(source);
    if (!chunks) {
      chunks = new Map();
      sources.set(source, chunks);
    }
    let entry = chunks.get(chunk);
    if (!entry) {
      entry = { chunk, size, symbols: [] };
      chunks.set(chunk, entry);
    }
    entry.symbols.push({
      symbol,
      ...(context && { context }),
    });
  }
  return Array.from(sources, ([source, chunks]) => ({ source, chunks: [...chunks.values()] }));
}
