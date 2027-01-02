import {
  $,
  component$,
  noSerialize,
  type NoSerialize,
  useSignal,
  useTask$,
  useVisibleTask$,
} from '@qwik.dev/core';
import { getViteClientContext, type DevQrlSnapshot } from '@qwik.dev/devtools/kit';
import { getDevtoolsRpc } from '../../devtools/rpc';
import type { QrlChunk } from './qrl-chunks';
import { QrlGraph } from './QrlGraph';
import { Performance } from '../Performance/Performance';
import { getPageDataSource } from '../../devtools/page-data-source';
import type { DevtoolsState } from '../../devtools/state';
import type { HistoryView } from './qrl-history';
import { clearPageHistory, watchHistory, watchQrlSegments } from './qrl-session';
import './qrl-chunks.css';

const loading = 'Loading compiled QRLs…';
const disconnected =
  'Disconnected from the Vite dev server. Reconnect or reload to see compiled QRLs.';

const DevQrlChunks = component$<{ state?: DevtoolsState }>(({ state }) => {
  const segments = useSignal<DevQrlSnapshot>();
  const history = useSignal<NoSerialize<HistoryView>>();
  const status = useSignal(loading);
  const refreshHistory = useSignal<NoSerialize<() => void>>();
  const clear = $(async () => {
    await clearPageHistory(getPageDataSource());
    history.value = undefined;
    refreshHistory.value?.();
  });

  useTask$(({ track }) => {
    if (state && !track(() => status.value) && track(() => state.clearPerformanceRequested)) {
      state.clearPerformanceRequested = false;
      return clear();
    }
  });

  useVisibleTask$(
    async ({ cleanup }) => {
      let disposed = false;
      let stop: (() => void) | undefined;
      const page = watchHistory(getPageDataSource(), (view) => {
        history.value = noSerialize(view);
      });
      refreshHistory.value = noSerialize(page.refresh);
      cleanup(() => {
        disposed = true;
        stop?.();
        page.stop();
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
            if (!snapshot || snapshot.sessionId !== segments.value?.sessionId) {
              history.value = undefined;
            }
            page.setSnapshot(snapshot);
            segments.value = snapshot ?? undefined;
            if (snapshot === undefined) {
              status.value = disconnected;
            } else if (snapshot === null) {
              status.value = 'The Qwik Vite plugin does not provide development segments.';
            } else {
              status.value = '';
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
    <>
      <p role="status">{status.value}</p>
      {state && status.value !== loading && (
        <Performance state={state} deferClear={status.value === disconnected} />
      )}
    </>
  ) : (
    <QrlGraph
      development
      rows={segments.value?.rows ?? []}
      history={history.value}
      clear$={clear}
    />
  );
});

export const QrlChunks = component$<{ report?: QrlChunk[]; state?: DevtoolsState }>(
  ({ report, state }) => (
    <section class="qrl-chunks flex min-w-0 flex-col gap-4">
      {report === undefined ? (
        <DevQrlChunks state={state} />
      ) : report.length ? (
        <QrlGraph rows={report} />
      ) : (
        <p>No QRLs with source and chunk information found.</p>
      )}
    </section>
  )
);
