import { component$, useSignal, useVisibleTask$ } from '@qwik.dev/core';
import { getViteClientContext, type DevQrlSegment } from '@qwik.dev/devtools/kit';
import { getDevtoolsRpc } from '../../devtools/rpc';
import type { QrlChunk } from './qrl-chunks';
import { QrlGraph } from './QrlGraph';
import { watchQrlSegments } from './qrl-session';
import './qrl-chunks.css';

const disconnected = 'Disconnected from the Vite dev server. Reconnect to see compiled QRLs.';

const DevQrlChunks = component$(() => {
  const rows = useSignal<DevQrlSegment[]>();
  const status = useSignal('Loading compiled QRLs…');

  useVisibleTask$(
    async ({ cleanup }) => {
      let disposed = false;
      let stop: (() => void) | undefined;
      cleanup(() => {
        disposed = true;
        stop?.();
      });
      try {
        const rpc = await getDevtoolsRpc();
        if (disposed) {
          return;
        }
        stop = watchQrlSegments(
          getViteClientContext(),
          () => rpc.getQrlSegments(),
          (snapshot) => {
            if (snapshot === undefined) {
              status.value = disconnected;
            } else if (snapshot === null) {
              status.value = 'The Qwik Vite plugin does not provide development segments.';
            } else {
              status.value = '';
              rows.value = snapshot.rows;
            }
          }
        );
      } catch {
        if (!disposed) {
          status.value = disconnected;
        }
      }
    },
    { strategy: 'document-ready' }
  );

  return status.value ? (
    <p role="status">{status.value}</p>
  ) : (
    <QrlGraph development rows={rows.value ?? []} />
  );
});

export const QrlChunks = component$<{ report?: QrlChunk[] }>(({ report }) => (
  <section class="qrl-chunks flex min-w-0 flex-col gap-4">
    {report === undefined ? (
      <DevQrlChunks />
    ) : report.length ? (
      <QrlGraph rows={report} />
    ) : (
      <p>No QRLs with source and chunk information found.</p>
    )}
  </section>
));
