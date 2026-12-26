import { moduleTimingKey, QRL_COMPONENT_CONTEXT } from '@qwik.dev/devtools/kit';
import type {
  DevQrlSegment,
  QwikModuleTiming,
  QwikModuleTimings,
  QwikPerfEntryRemembered,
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

export function syncSession(sessionId: string | undefined, timings?: QwikModuleTimings) {
  if (timings && sessionId) {
    if (timings.sessionId && timings.sessionId !== sessionId) {
      timings.clear(true);
    }
    timings.sessionId = sessionId;
  }
}

function kindOf(context?: string): ExecutionKind {
  if (context === QRL_COMPONENT_CONTEXT) {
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

interface Owners {
  segments: DevQrlSegment[];
  bareVersion?: number;
}

function sameOwners(current: Owners, next: Owners) {
  return (
    current.bareVersion === next.bareVersion &&
    current.segments.length === next.segments.length &&
    current.segments.every((row, i) => {
      const other = next.segments[i];
      return (
        row.symbol === other.symbol &&
        row.source === other.source &&
        row.context === other.context &&
        row.resourceKey === other.resourceKey &&
        row.timingUnavailable === other.timingUnavailable &&
        (row.version ?? 0) === (other.version ?? 0)
      );
    })
  );
}

// Page observations can arrive before their compiler snapshot. Keep references, including
// unmatched entries, in ingestion order until a store reset or detail eviction.
type Observation =
  | { call: QwikPerfEntryRemembered }
  | { resource: QwikModuleTiming; index: number }
  | { total: QwikPerfEntryRemembered };

export function createHistoryIndex(
  segments: DevQrlSegment[],
  bareModules?: ReadonlyMap<string, number>,
  snapshot?: QwikPerfEntryRemembered[],
  timings?: QwikModuleTimings,
  unavailableModules?: ReadonlyMap<string, number>
) {
  const rows = new Map<string, TimingSummary>();
  const modules = new Map<string, TimingEvent[]>();
  const byResource = new Map<string, Owners>();
  const byModule = new Map<string, Owners>();
  const observations = new Map<string, Observation[]>();
  const counts = new Map<string, number>();
  const renders = new Map<string, { entry: QwikPerfEntryRemembered; owners: Set<DevQrlSegment> }>();
  let revision = 0;
  for (const entry of (timings?.ssrSnapshotStale ? undefined : snapshot) ?? []) {
    if (
      entry.viteId &&
      entry.phase === 'ssr' &&
      Number.isFinite(entry.duration) &&
      entry.duration >= 0
    ) {
      renders.set(entry.viteId, { entry, owners: new Set() });
    }
  }

  // Only one module may own a render. A second owner hides the result until it goes away.
  function updateServerRender(row: DevQrlSegment, added: boolean) {
    if (row.context !== QRL_COMPONENT_CONTEXT) {
      return;
    }
    const render = renders.get(row.source + '_' + row.symbol);
    if (!render) {
      return;
    }
    const { entry, owners } = render;
    if (added) {
      owners.add(row);
    } else {
      owners.delete(row);
    }
    for (const owner of owners) {
      rows.get(historyKey(owner))!.serverRender =
        owners.size === 1 &&
        entry.component === owner.symbol &&
        (entry.version ?? 0) === (owner.version ?? 0)
          ? entry.duration
          : undefined;
    }
  }

  function findExecution(entry: QwikPerfEntryRemembered) {
    const row =
      entry.viteId &&
      byModule
        .get(entry.viteId)
        ?.segments.find(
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
      ...(entry.outcome !== 'invoked' && { execution: entry.duration }),
    };
    revision++;
    const key = historyKey(row);
    const summary = rows.get(key)!;
    insert(summary.events, event);
    if (entry.outcome === 'threw' || entry.outcome === 'rejected' || entry.outcome === 'invoked') {
      return;
    }
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    summary.execution = (summary.execution ?? 0) + entry.duration;
    summary.average = summary.execution / count;
    summary.maximum = Math.max(summary.maximum ?? 0, entry.duration);
  }

  function resourceOwners(entry: Pick<QwikModuleTiming, 'chunk' | 'version'>) {
    const group = byResource.get(entry.chunk);
    if (!group || !Number.isSafeInteger(entry.version) || entry.version < 0) {
      return;
    }
    // Vite can bump an importer's URL timestamp without recompiling its source.
    if (
      group.segments.some((row) => {
        const version = row.version ?? 0;
        return entry.version ? entry.version >= version : (group.bareVersion ?? 0) === version;
      })
    ) {
      return group.segments;
    }
  }

  const offset = timings?.offset ?? 0;
  function onResource(entry: QwikModuleTiming, index: number) {
    const owners = resourceOwners(entry);
    if (!owners) {
      return;
    }
    const event: TimingEvent = {
      id: 'resource-' + (timings?.generation ?? 0) + '-' + (offset + index),
      kind: 'Download',
      start: entry.start,
      end: entry.start + entry.duration,
      download: entry.duration,
      wait: entry.wait,
      receive: entry.receive,
      transferSize: entry.transferSize,
    };
    revision++;
    const chunk = owners[0].chunk;
    const requests = modules.get(chunk) ?? [];
    insert(requests, event);
    modules.set(chunk, requests);
    if (owners.length === 1) {
      const summary = rows.get(historyKey(owners[0]))!;
      insert(summary.events, event);
      summary.download = (summary.download ?? 0) + entry.duration;
    }
  }

  function apply(observation: Observation) {
    if ('call' in observation) {
      onExecution(observation.call);
    } else if ('resource' in observation) {
      onResource(observation.resource, observation.index);
    } else {
      // Lifetime totals replace the retained prefix. Calls after this checkpoint add to it.
      const entry = observation.total;
      const row = findExecution(entry);
      if (!row || !entry.callCount || entry.totalDuration === undefined) {
        return;
      }
      const key = historyKey(row);
      const summary = rows.get(key)!;
      counts.set(key, entry.callCount);
      summary.execution = entry.totalDuration;
      summary.maximum = entry.maximumDuration;
      summary.average = entry.totalDuration / entry.callCount;
    }
  }

  function record(chunk: string | undefined, observation: Observation) {
    if (chunk) {
      const log = observations.get(chunk) ?? [];
      log.push(observation);
      observations.set(chunk, log);
      apply(observation);
    }
  }

  function reconcile(segments: DevQrlSegment[]) {
    const next = new Map<string, Owners>();
    for (const row of segments) {
      let group = next.get(row.chunk);
      if (!group) {
        group = { segments: [], bareVersion: bareModules?.get(row.chunk) };
        next.set(row.chunk, group);
      }
      group.segments.push(row);
    }
    for (const [chunk, current] of byModule) {
      const replacement = next.get(chunk);
      if (replacement && sameOwners(current, replacement)) {
        next.delete(chunk);
        continue;
      }
      revision++;
      byResource.delete(current.segments[0].resourceKey ?? moduleTimingKey(chunk));
      byModule.delete(chunk);
      modules.delete(chunk);
      for (const row of current.segments) {
        const key = historyKey(row);
        updateServerRender(row, false);
        rows.delete(key);
        counts.delete(key);
      }
    }
    // Only added and changed modules need to replay their page observations.
    for (const [chunk, group] of next) {
      revision++;
      const resourceKey = group.segments[0].resourceKey ?? moduleTimingKey(chunk);
      byResource.set(resourceKey, group);
      byModule.set(chunk, group);
      for (const row of group.segments) {
        rows.set(historyKey(row), {
          events: [],
          timingUnavailable:
            unavailableModules?.get(row.chunk) === (row.version ?? 0) || row.timingUnavailable,
        });
        updateServerRender(row, true);
      }
      for (const [version, duration] of timings?.previous.get(resourceKey) ?? []) {
        if (resourceOwners({ chunk: resourceKey, version })?.length === 1) {
          const summary = rows.get(historyKey(group.segments[0]))!;
          summary.download = (summary.download ?? 0) + duration;
        }
      }
      for (const observation of observations.get(resourceKey) ?? []) {
        apply(observation);
      }
      for (const observation of observations.get(chunk) ?? []) {
        apply(observation);
      }
    }
  }

  reconcile(segments);
  let truncated = offset > 0;
  let called = 0;
  let received = 0;
  return {
    reconcile,
    get revision() {
      return revision;
    },
    update(
      calls: QwikPerfEntryRemembered[],
      resources: QwikModuleTiming[],
      totals?: QwikPerfEntryRemembered[]
    ): HistoryView {
      while (called < calls.length) {
        const call = calls[called++];
        if (timings?.sessionStart === undefined || call.start >= timings.sessionStart) {
          record(call.viteId, { call });
        }
      }
      while (received < resources.length) {
        const resource = resources[received];
        record(resource.chunk, { resource, index: received++ });
      }
      if (totals) {
        truncated = true;
      }
      if (totals && timings?.sessionStart === undefined) {
        for (const total of totals) {
          record(total.viteId, { total });
        }
      }
      return { rows, modules, truncated };
    },
  };
}
