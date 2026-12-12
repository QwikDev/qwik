export const QRL_CHUNKS_RPC = 'qwik-devtools:qrl-chunks';

export interface QrlRow {
  source: string;
  symbol: string;
  context?: string;
  chunk: string;
  size?: number;
}

export interface QrlChunk extends QrlRow {
  size: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readQrlChunks(json: string): QrlChunk[] {
  const manifest: unknown = JSON.parse(json);
  if (!isRecord(manifest)) {
    throw new Error('Expected a Qwik manifest.');
  }
  const { mapping, symbols, bundles } = manifest;
  if (!isRecord(mapping) || !isRecord(symbols) || !isRecord(bundles)) {
    throw new Error('Expected a Qwik manifest.');
  }

  const rows: QrlChunk[] = [];
  for (const [symbol, chunk] of Object.entries(mapping)) {
    const info = symbols[symbol];
    const bundle = typeof chunk === 'string' ? bundles[chunk] : undefined;
    if (
      typeof chunk === 'string' &&
      isRecord(info) &&
      typeof info.origin === 'string' &&
      isRecord(bundle) &&
      typeof bundle.size === 'number' &&
      Number.isSafeInteger(bundle.size) &&
      bundle.size >= 0
    ) {
      rows.push({
        source: info.origin,
        symbol,
        ...(typeof info.ctxName === 'string' && { context: info.ctxName }),
        chunk,
        size: bundle.size,
      });
    }
  }
  return rows;
}

export function groupQrlChunks(rows: QrlRow[]) {
  const sources = new Map<
    string,
    Map<string, { chunk: string; size?: number; symbols: Pick<QrlRow, 'symbol' | 'context'>[] }>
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
    entry.symbols.push({ symbol, ...(context && { context }) });
  }
  return Array.from(sources, ([source, chunks]) => ({ source, chunks: [...chunks.values()] }));
}
