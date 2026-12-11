import { component$, useSignal } from '@qwik.dev/core';
import { readQrlChunks, type QrlChunk } from './qrl-chunks';

export const QrlChunks = component$<{ report?: QrlChunk[] }>(({ report }) => {
  const rows = useSignal<QrlChunk[]>();
  const error = useSignal('');
  const displayedRows = report ?? rows.value;

  return (
    <section class="flex min-h-0 flex-col gap-3">
      {report === undefined && (
        <label class="flex flex-wrap items-center gap-3">
          <span>Open q-manifest.json from a Qwik client build</span>
          <input
            type="file"
            accept=".json,application/json"
            onChange$={async (_, input) => {
              const file = input.files?.[0];
              if (!file) {
                return;
              }
              error.value = '';
              rows.value = undefined;
              try {
                rows.value = readQrlChunks(await file.text());
              } catch {
                error.value = 'Could not read this file as a Qwik manifest.';
              }
            }}
          />
        </label>
      )}
      {error.value && <p role="alert">{error.value}</p>}
      {displayedRows?.length === 0 && <p>No QRLs with source and chunk information found.</p>}
      {!!displayedRows?.length && (
        <div class="overflow-auto">
          <table class="w-full text-left text-sm">
            <thead>
              <tr>
                <th class="p-2">Source file</th>
                <th class="p-2">QRL symbol</th>
                <th class="p-2">Output chunk</th>
                <th class="p-2">Chunk size (manifest)</th>
              </tr>
            </thead>
            <tbody>
              {displayedRows.map((row) => (
                <tr key={row.symbol}>
                  <td class="p-2 wrap-anywhere">{row.source}</td>
                  <td class="p-2">{row.symbol}</td>
                  <td class="p-2 wrap-anywhere">{row.chunk}</td>
                  <td class="p-2 whitespace-nowrap">{row.size.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
