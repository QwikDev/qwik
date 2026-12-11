import { component$, useSignal } from '@qwik.dev/core';
import { groupQrlChunks, readQrlChunks, type QrlChunk } from './qrl-chunks';

export const QrlChunks = component$<{ report?: QrlChunk[] }>(({ report }) => {
  const rows = useSignal<QrlChunk[]>();
  const error = useSignal('');
  const displayedRows = report ?? rows.value;
  const sources = groupQrlChunks(displayedRows ?? []);
  const firstSource = sources.find(({ source }) => !/^\.\.[/\\]/.test(source)) ?? sources[0];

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
      {!!sources.length && (
        <>
          <p class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium">
            <span>Source file</span>
            <span aria-hidden="true">→</span>
            <span>QRL symbols</span>
            <span aria-hidden="true">→</span>
            <span>Output chunk</span>
          </p>
          <div class="border-border overflow-hidden rounded-lg border">
            {sources.map(({ source, chunks }) => (
              <details
                class="group/source border-border border-b last:border-b-0"
                key={source}
                open={source === firstSource.source}
              >
                <summary class="bg-card hover:bg-card-item-hover-bg focus-visible:outline-primary flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" class="group-open/source:rotate-90">
                    ▸
                  </span>
                  <code class="min-w-0 flex-1 font-mono text-sm font-semibold wrap-anywhere">
                    {source}
                  </code>
                  <span class="text-muted-foreground text-xs whitespace-nowrap">
                    {chunks.length} {chunks.length === 1 ? 'chunk' : 'chunks'}
                  </span>
                </summary>
                <ul class="border-border space-y-2 border-t p-3 sm:p-4">
                  {chunks.map(({ chunk, size, symbols }) => (
                    <li
                      class="border-border grid min-w-0 gap-2 rounded-md border p-3 sm:grid-cols-[minmax(8rem,1fr)_2rem_minmax(0,2fr)] sm:items-center"
                      key={chunk}
                    >
                      <div class="min-w-0">
                        <p class="text-muted-foreground mb-1 text-xs">
                          {symbols.length === 1 ? 'QRL symbol' : 'QRL symbols'}
                        </p>
                        <ul class="space-y-1">
                          {symbols.map(({ symbol, context }) => (
                            <li key={symbol} class="font-mono text-sm font-medium wrap-anywhere">
                              {context && <span class="text-primary mr-2">{context}</span>}
                              {symbol}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div class="text-primary text-lg" aria-hidden="true">
                        <span class="hidden sm:inline">→</span>
                        <span class="sm:hidden">↓</span>
                      </div>
                      <div class="bg-card min-w-0 rounded-md px-3 py-2">
                        <div class="text-muted-foreground mb-1 flex flex-wrap justify-between gap-x-3 text-xs">
                          <span>Output chunk</span>
                          <span>Manifest size {size.toLocaleString()}</span>
                        </div>
                        <code class="block font-mono text-sm wrap-anywhere">{chunk}</code>
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      )}
    </section>
  );
});
