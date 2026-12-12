import type {
  DevQrlSegment,
  QwikModuleTiming,
  QwikModuleTimings,
  QwikPerfEntryRemembered,
  QwikPerfStoreRemembered,
} from '@qwik.dev/devtools/kit';
import type { QrlRow } from './qrl-chunks';

export const historyKey = (row: QrlRow) => JSON.stringify([row.source, row.symbol, row.chunk]);

type ExecutionKind = 'Render' | 'Hook' | 'Event' | 'QRL';

export function historyPage<T extends { id: string }>(
  events: T[],
  page: number,
  size: number,
  anchor?: string
) {
  const pages = Math.max(1, Math.ceil(events.length / size));
  const index = anchor ? events.findIndex((event) => event.id === anchor) : -1;
  const current =
    index < 0 ? Math.min(page, pages - 1) : Math.floor((events.length - 1 - index) / size);
  const end = events.length - current * size;
  return { pages, current, visible: events.slice(Math.max(0, end - size), end).reverse() };
}

export interface TimingEvent {
  id: string;
  kind: ExecutionKind | 'Download';
  start: number;
  end: number;
  download?: number;
  wait?: number;
  receive?: number;
  transferSize?: number;
  execution?: number;
  outcome?: QwikPerfEntryRemembered['outcome'];
}

export interface TimingSummary {
  events: TimingEvent[];
  timingUnavailable?: boolean;
  serverRender?: number;
  execution?: number;
  average?: number;
  maximum?: number;
  download?: number;
}

export interface HistoryView {
  truncated?: boolean;
  rows: Map<string, TimingSummary>;
  modules: Map<string, TimingEvent[]>;
}

export function syncSession(
  sessionId: string | undefined,
  perf: QwikPerfStoreRemembered | null,
  timings?: QwikModuleTimings
) {
  if (timings && sessionId) {
    if (timings.sessionId && timings.sessionId !== sessionId) {
      perf?.clear?.();
      timings.clear();
    }
    timings.sessionId = sessionId;
  }
}

function kindOf(context?: string): ExecutionKind {
  if (context === 'component$') {
    return 'Render';
  }
  if (context?.startsWith('use')) {
    return 'Hook';
  }
  return context?.startsWith('on') ? 'Event' : 'QRL';
}

// Both streams arrive in batches. Insert delayed observations by completion time.
function insert(events: TimingEvent[], event: TimingEvent) {
  let i = events.length;
  while (i && events[i - 1].end > event.end) {
    i--;
  }
  events.splice(i, 0, event);
}

// The server stores the latest successful render per source and symbol, on a
// different clock from the page. Never insert it into the client event stream.
function attachServerRenders(
  segments: DevQrlSegment[],
  rows: Map<string, TimingSummary>,
  snapshot: QwikPerfEntryRemembered[]
) {
  const components = new Map<string, DevQrlSegment | null>();
  for (const row of segments) {
    if (row.context === 'component$') {
      // Match the full ID emitted by __qwik_wrap_render__. Skip ambiguous owners.
      const id = row.source + '_' + row.symbol;
      components.set(id, components.has(id) ? null : row);
    }
  }
  for (const entry of snapshot) {
    const row = entry.viteId && components.get(entry.viteId);
    if (
      row &&
      entry.phase === 'ssr' &&
      entry.component === row.symbol &&
      (entry.version ?? 0) === (row.version ?? 0) &&
      Number.isFinite(entry.duration) &&
      entry.duration >= 0
    ) {
      rows.get(historyKey(row))!.serverRender = entry.duration;
    }
  }
}

export function createHistoryIndex(
  segments: DevQrlSegment[],
  bareModules?: ReadonlyMap<string, number>,
  snapshot?: QwikPerfEntryRemembered[],
  timings?: QwikModuleTimings
) {
  const rows = new Map<string, TimingSummary>();
  const modules = new Map<string, TimingEvent[]>();
  const byModule = new Map<string, DevQrlSegment[]>();
  const counts = new Map<string, number>();
  let revision = 0;
  for (const row of segments) {
    const group = byModule.get(row.chunk) ?? [];
    group.push(row);
    byModule.set(row.chunk, group);
    rows.set(historyKey(row), { events: [], timingUnavailable: row.timingUnavailable });
  }

  if (snapshot?.length) {
    attachServerRenders(segments, rows, snapshot);
  }

  function findExecution(entry: QwikPerfEntryRemembered) {
    const row =
      entry.viteId &&
      byModule
        .get(entry.viteId)
        ?.find(
          (candidate) =>
            candidate.symbol === entry.component &&
            (candidate.version ?? 0) === (entry.version ?? 0)
        );
    if (!row || entry.phase !== 'csr' || !Number.isFinite(entry.duration) || entry.duration < 0) {
      return;
    }
    return row;
  }

  function onExecution(entry: QwikPerfEntryRemembered) {
    const row = findExecution(entry);
    if (!row) {
      return;
    }
    const event: TimingEvent = {
      id: 'call-' + entry.id,
      kind: kindOf(row.context),
      start: entry.start,
      end: entry.end,
      outcome: entry.outcome,
      execution: entry.duration,
    };
    revision++;
    const key = historyKey(row);
    const summary = rows.get(key)!;
    insert(summary.events, event);
    if (entry.outcome === 'threw' || entry.outcome === 'rejected') {
      return;
    }
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    summary.execution = (summary.execution ?? 0) + entry.duration;
    summary.average = summary.execution / count;
    summary.maximum = Math.max(summary.maximum ?? 0, entry.duration);
  }

  function resourceOwners(entry: Pick<QwikModuleTiming, 'chunk' | 'version'>) {
    const owners = byModule.get(entry.chunk);
    const version = entry.version || bareModules?.get(entry.chunk) || 0;
    if (!owners || !owners.some((row) => (row.version ?? 0) === version)) {
      return;
    }
    return owners;
  }

  const offset = timings?.offset ?? 0;
  if (timings?.offset) {
    for (const entry of timings.previous.values()) {
      const owners = resourceOwners(entry);
      if (owners?.length === 1) {
        rows.get(historyKey(owners[0]))!.download = entry.duration;
      }
    }
  }

  function onResource(entry: QwikModuleTiming, index: number) {
    const owners = resourceOwners(entry);
    if (!owners) {
      return;
    }
    const event: TimingEvent = {
      id: 'resource-' + (offset + index),
      kind: 'Download',
      start: entry.start,
      end: entry.start + entry.duration,
      download: entry.duration,
      wait: entry.wait,
      receive: entry.receive,
      transferSize: entry.transferSize,
    };
    revision++;
    const requests = modules.get(entry.chunk) ?? [];
    insert(requests, event);
    modules.set(entry.chunk, requests);
    if (owners.length === 1) {
      const summary = rows.get(historyKey(owners[0]))!;
      insert(summary.events, event);
      summary.download = (summary.download ?? 0) + entry.duration;
    }
  }

  let truncated = offset > 0;
  let called = 0;
  let received = 0;
  return {
    get revision() {
      return revision;
    },
    update(
      calls: QwikPerfEntryRemembered[],
      resources: QwikModuleTiming[],
      totals?: QwikPerfEntryRemembered[]
    ): HistoryView {
      while (called < calls.length) {
        onExecution(calls[called++]);
      }
      while (received < resources.length) {
        onResource(resources[received], received++);
      }
      // On first read after eviction, restore lifetime metrics, including symbols with
      // no retained details. Subsequent frames only process newly completed calls.
      if (totals) {
        truncated = true;
        for (const entry of totals) {
          const row = findExecution(entry);
          if (!row || !entry.callCount || entry.totalDuration === undefined) {
            continue;
          }
          const key = historyKey(row);
          const summary = rows.get(key)!;
          counts.set(key, entry.callCount);
          summary.execution = entry.totalDuration;
          summary.maximum = entry.maximumDuration;
          summary.average = entry.totalDuration / entry.callCount;
        }
      }
      return { rows, modules, truncated };
    },
  };
}
