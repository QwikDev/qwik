import {
  DEVTOOLS_MESSAGES,
  type DevQrlSnapshot,
  type ViteClientContext,
  type PageDataSource,
  type QwikPerfStoreRemembered,
  type QwikModuleTimings,
} from '@qwik.dev/devtools/kit';

import { createHistoryIndex, syncSession, type HistoryView } from './qrl-history';

export function watchQrlSegments(
  hot: ViteClientContext,
  read: () => Promise<DevQrlSnapshot | null>,
  update: (data: DevQrlSnapshot | null | undefined) => void
) {
  let request = 0;
  let revision = -1;
  let reading = false;
  let pending = -1;
  let sessionId: string | undefined;
  const disconnected = () => {
    request++;
    revision = -1;
    reading = false;
    pending = -1;
    update(undefined);
  };
  const refresh = async () => {
    reading = true;
    const current = ++request;
    try {
      const next = await read();
      if (
        current === request &&
        (!next || next.sessionId !== sessionId || next.revision > revision)
      ) {
        sessionId = next?.sessionId;
        revision = next?.revision ?? -1;
        update(next);
      }
    } catch {
      if (current === request) {
        disconnected();
      }
    } finally {
      if (current === request) {
        reading = false;
        const target = pending;
        pending = -1;
        if (target > revision) {
          void refresh();
        }
      }
    }
  };
  const event = DEVTOOLS_MESSAGES.events.qrlSegments;
  // Vite queues RPC replies behind the current event.
  const onChange = (target?: number) => {
    // Coalesce compilation bursts and avoid a second read if the snapshot already covers them.
    const next = typeof target === 'number' ? target : revision + 1;
    if (reading) {
      pending = Math.max(pending, next);
    } else if (next > revision) {
      void refresh();
    }
  };
  hot.on(event, onChange);
  hot.on('vite:ws:connect', onChange);
  hot.on('vite:ws:disconnect', disconnected);
  onChange();
  return () => {
    request++;
    hot.off?.(event, onChange);
    hot.off?.('vite:ws:connect', onChange);
    hot.off?.('vite:ws:disconnect', disconnected);
  };
}

export async function clearPageHistory(source: PageDataSource) {
  const [perf, preloads] = await Promise.all([source.readPerfData(), source.readPreloadStore()]);
  perf?.clear?.();
  preloads?.moduleTimings?.clear();
}

export function watchHistory(
  source: PageDataSource,
  snapshot: DevQrlSnapshot,
  publish: (history: HistoryView) => void
) {
  let index: ReturnType<typeof createHistoryIndex> | undefined;
  let previousTimings: QwikModuleTimings | undefined;
  let timingGeneration: number | undefined;
  let executionOffset: number | undefined;
  let resourceOffset: number | undefined;
  let loadedVersions: number | undefined;
  let previous: QwikPerfStoreRemembered | null = null;
  let generation: number | undefined;
  let disposed = false;
  let frame = 0;
  let request = 0;
  const refresh = async () => {
    frame = 0;
    const current = ++request;
    const [perf, preloads] = await Promise.all([
      source.readPerfData().catch(() => null),
      source.readPreloadStore().catch(() => null),
    ]);
    if (disposed || current !== request) {
      return;
    }
    const timings = preloads?.moduleTimings;
    syncSession(snapshot.sessionId, perf, timings);
    let reset = false;
    if (
      !index ||
      perf !== previous ||
      generation !== perf?.generation ||
      executionOffset !== perf?.executionOffset ||
      resourceOffset !== timings?.offset ||
      loadedVersions !== perf?.bareModules?.size ||
      previousTimings !== timings ||
      timingGeneration !== timings?.generation
    ) {
      reset = true;
      previousTimings = timings;
      timingGeneration = timings?.generation;
      loadedVersions = perf?.bareModules?.size;
      executionOffset = perf?.executionOffset;
      resourceOffset = timings?.offset;
      index = createHistoryIndex(snapshot.rows, perf?.bareModules, perf?.ssr, timings);
      previous = perf;
      generation = perf?.generation;
    }
    const before = index.revision;
    const view = index.update(
      perf?.executions ?? [],
      timings?.entries ?? [],
      reset && executionOffset ? perf?.csr : undefined
    );
    if (reset || index.revision !== before) {
      publish(view);
    }
  };
  const schedule = () => {
    if (!frame) {
      frame = requestAnimationFrame(refresh);
    }
  };
  const stop = source.subscribeTimingUpdates?.(schedule);
  schedule();
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    stop?.();
  };
}
