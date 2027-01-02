import {
  QRL_COMPONENT_MARKER,
  type QwikPerfEntryRemembered as PerfEntry,
  type QwikPerfStoreRemembered,
} from '@qwik.dev/devtools/kit';

export interface PerfParsedNames {
  componentName: string;
  eventName?: string;
}

export function parseComponentAndEventName(component: string): PerfParsedNames {
  const [componentName, rest = ''] = component.split(QRL_COMPONENT_MARKER, 2);
  const parts = rest.split('_').filter(Boolean);
  const eventName = parts.find((p) => /^use[A-Z_]/.test(p) || /^on[A-Z_]/.test(p));
  return { componentName, eventName };
}

export type PerfGroupedCsrItem = PerfEntry & PerfParsedNames;

/** Group client activity by the original server entry, omitting unmatched client-only records. */
export function groupCsrBySsr(data: QwikPerfStoreRemembered) {
  const ssrByName = new Map<string, PerfEntry>();
  const result = new WeakMap<PerfEntry, PerfGroupedCsrItem[]>();
  for (const ssrItem of data.ssr) {
    ssrByName.set(parseComponentAndEventName(ssrItem.component).componentName, ssrItem);
    result.set(ssrItem, []);
  }

  for (const csrItem of data.csr) {
    const parsed = parseComponentAndEventName(csrItem.component);
    const ssrItem = ssrByName.get(parsed.componentName);
    if (!ssrItem) {
      continue;
    }
    result.get(ssrItem)!.push({ ...csrItem, ...parsed });
  }

  return result;
}
