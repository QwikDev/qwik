import { component$, useSignal } from '@qwik.dev/core';
import { readQrlChunks, type QrlChunk } from './qrl-chunks';
import { QrlGraph } from './QrlGraph';
import './qrl-chunks.css';

export const QrlChunks = component$<{ report?: QrlChunk[] }>(({ report }) => {
  const rows = useSignal<QrlChunk[]>();
  const error = useSignal('');
  const version = useSignal(0);
  const displayedRows = report ?? rows.value;

  return (
    <section class="qrl-chunks flex min-w-0 flex-col gap-4">
      {report === undefined && (
        <label class="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span>Open q-manifest.json from a Qwik client build</span>
          <input
            class="file:border-border file:bg-card file:text-foreground hover:file:bg-card-item-hover-bg min-w-0 max-w-full text-sm file:mr-3 file:cursor-pointer file:rounded-md file:border file:px-3 file:py-1.5"
            type="file"
            accept=".json,application/json"
            onChange$={async (_, input) => {
              const file = input.files?.[0];
              if (!file) {
                return;
              }
              error.value = '';
              rows.value = undefined;
              const request = ++version.value;
              try {
                const json = await file.text();
                if (request === version.value) {
                  rows.value = readQrlChunks(json);
                }
              } catch {
                if (request === version.value) {
                  error.value = 'Could not read this file as a Qwik manifest.';
                }
              }
            }}
          />
        </label>
      )}
      {error.value && <p role="alert">{error.value}</p>}
      {displayedRows?.length === 0 && <p>No QRLs with source and chunk information found.</p>}
      {!!displayedRows?.length && <QrlGraph key={version.value} rows={displayedRows} />}
    </section>
  );
});
