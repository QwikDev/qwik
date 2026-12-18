import type { QrlChunk } from '@qwik.dev/devtools/kit';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readQrlChunks(source: string | Uint8Array): QrlChunk[] {
  const json = typeof source === 'string' ? source : new TextDecoder().decode(source);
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
