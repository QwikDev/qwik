import type { QwikPerfStoreRemembered } from '@qwik.dev/devtools/kit';
import {
  groupCsrBySsr,
  parseComponentAndEventName,
  type PerfCsrItem,
  type PerfGroupedCsrItem,
  type PerfSsrItem,
} from './transformPerformanceData';
import { formatMs } from './utils/formatMs';

export type PerfPayload = QwikPerfStoreRemembered;

export interface PerfOverviewVm {
  totalRenderTime: number;
  totalCalls: number;
  avgTime: number;
  slowestComponent?: {
    componentName: string;
    avgTime: number;
    totalTime: number;
    calls: number;
  };
}

export interface PerfComponentVm {
  componentName: string;
  totalTime: number;
  calls: number;
  avgTime: number;
  ssr?: PerfSsrItem;
  csrItems: PerfGroupedCsrItem[];
}

export interface PerfEventVm {
  eventName: string;
  time: number;
  calls: number;
}

export interface PerfViewModel {
  overview: PerfOverviewVm;
  components: PerfComponentVm[];
}

/** Card label for a component's server renders; setup-only entries have no `renderCount`. */
export function describeSsrRenders(ssr: PerfSsrItem | undefined): string {
  if (typeof ssr?.renderCount !== 'number') {
    return 'SSR: -';
  }
  return `SSR: ${formatMs(ssr.duration)} × ${ssr.renderCount}`;
}

// Hosts predating the context field only provided component-oriented summaries.
export function isRenderEntry(item: PerfPayload['csr'][number]) {
  return item.context === undefined || item.context === 'component$';
}

function getCallsFromCsr(item: PerfGroupedCsrItem): number {
  return item.callCount ?? item.renderCount ?? 1;
}

function totalDuration(item: PerfGroupedCsrItem): number {
  // Older hosts only recorded the latest duration.
  return item.totalDuration ?? (getCallsFromCsr(item) > 1 ? NaN : item.duration);
}

export function computeEventRows(csrItems: PerfGroupedCsrItem[]): PerfEventVm[] {
  const byEvent = new Map<string, { time: number; calls: number }>();
  for (const item of csrItems) {
    const eventName =
      item.context === 'component$' ? 'render' : (item.context ?? item.eventName ?? 'render');
    const prev = byEvent.get(eventName) || { time: 0, calls: 0 };
    prev.time += totalDuration(item);
    prev.calls += getCallsFromCsr(item);
    byEvent.set(eventName, prev);
  }
  return [...byEvent.entries()]
    .map(([eventName, v]) => ({ eventName, time: v.time, calls: v.calls }))
    .sort((a, b) => b.time - a.time);
}

function computeComponentVmFromCsr(
  componentName: string,
  csrItems: PerfGroupedCsrItem[],
  ssr?: PerfSsrItem
): PerfComponentVm {
  let totalTime = 0;
  let calls = 0;
  for (const item of csrItems) {
    if (isRenderEntry(item)) {
      totalTime += totalDuration(item);
      calls += getCallsFromCsr(item);
    }
  }
  const avgTime = calls > 0 ? totalTime / calls : 0;
  return { componentName, totalTime, calls, avgTime, ssr, csrItems };
}

// ---------------------------------------------------------------------------
// Component grouping helpers
// ---------------------------------------------------------------------------

/** Build component view-models when SSR entries are available. */
function groupComponentsBySsr(safe: PerfPayload): PerfComponentVm[] {
  const grouped = groupCsrBySsr(safe);
  const result: PerfComponentVm[] = [];
  for (const raw of safe.ssr) {
    const ssrItem: PerfSsrItem = { ...raw, phase: 'ssr' as const };
    const componentName = parseComponentAndEventName(ssrItem.component).componentName;
    const csrItems = grouped.get(raw as PerfSsrItem) || [];
    result.push(computeComponentVmFromCsr(componentName, csrItems, ssrItem));
  }
  const names = new Set(result.map((component) => component.componentName));
  const clientOnly = safe.csr.filter(
    (entry) => !names.has(parseComponentAndEventName(entry.component).componentName)
  );
  return result.concat(groupComponentsByName(clientOnly));
}

/** Build component view-models from CSR-only data, grouped by component name. */
function groupComponentsByName(csrRaw: PerfPayload['csr']): PerfComponentVm[] {
  const byName = new Map<string, PerfGroupedCsrItem[]>();
  for (const entry of csrRaw) {
    const csrItem: PerfCsrItem = { ...entry, phase: 'csr' as const };
    const parsed = parseComponentAndEventName(csrItem.component);
    const list = byName.get(parsed.componentName) || [];
    list.push({ ...csrItem, ...parsed });
    byName.set(parsed.componentName, list);
  }
  const result: PerfComponentVm[] = [];
  for (const [componentName, csrItems] of byName.entries()) {
    if (csrItems.some(isRenderEntry)) {
      result.push(computeComponentVmFromCsr(componentName, csrItems));
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Overview helpers
// ---------------------------------------------------------------------------

function computeOverview(components: PerfComponentVm[]): PerfOverviewVm {
  let totalRenderTime = 0;
  let totalCalls = 0;
  for (const c of components) {
    totalRenderTime += c.totalTime;
    totalCalls += c.calls;
  }
  const avgTime = totalCalls > 0 ? totalRenderTime / totalCalls : 0;

  const slowest = components
    .filter((c) => c.calls > 0 && Number.isFinite(c.avgTime))
    .reduce<PerfComponentVm | undefined>((acc, cur) => {
      if (!acc) {
        return cur;
      }
      return cur.avgTime > acc.avgTime ? cur : acc;
    }, undefined);

  return {
    totalRenderTime,
    totalCalls,
    avgTime,
    slowestComponent: slowest
      ? {
          componentName: slowest.componentName,
          avgTime: slowest.avgTime,
          totalTime: slowest.totalTime,
          calls: slowest.calls,
        }
      : undefined,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function computePerfViewModel(perf: PerfPayload | undefined | null): PerfViewModel {
  const safe: PerfPayload = perf || { ssr: [], csr: [] };

  const components = safe.ssr?.length
    ? groupComponentsBySsr(safe)
    : safe.csr?.length
      ? groupComponentsByName(safe.csr)
      : [];

  // Sort components by total time (desc) to make the list useful.
  components.sort((a, b) => b.totalTime - a.totalTime);

  return { overview: computeOverview(components), components };
}
