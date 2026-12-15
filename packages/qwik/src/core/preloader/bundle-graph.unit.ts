import { createDocument } from '@qwik.dev/core/testing';
import { afterEach, describe, expect, test, vi } from 'vitest';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalIntersectionObserver = globalThis.IntersectionObserver;

const createLinearGraph = (length: number) => {
  const serialized: (string | number)[] = [];
  for (let i = 0; i < length; i++) {
    const nameIndex = serialized.length;
    serialized.push(i === 0 ? 'entry-a.js' : `dep-${i}.js`);
    if (i < length - 1) {
      serialized.push(-10);
      serialized.push(nameIndex + 3);
    }
  }
  return serialized;
};

const importBundleGraph = async () => {
  const document = createDocument();
  Object.assign(document, { evaluate: () => ({ snapshotLength: 0 }) });
  Object.assign(globalThis, {
    window: { document },
    document,
    IntersectionObserver: class {},
  });
  vi.resetModules();
  const { setPlatform } = await import('../shared/platform/platform');
  const { getTestPlatform } = await import('../../testing/platform');
  setPlatform(getTestPlatform() as any);
  return import('./bundle-graph');
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  Object.assign(globalThis, {
    window: originalWindow,
    document: originalDocument,
    IntersectionObserver: originalIntersectionObserver,
  });
});

const loadGraph = (
  { loadBundleGraph }: Awaited<ReturnType<typeof importBundleGraph>>,
  serialized: (string | number)[]
) => {
  const text = JSON.stringify(serialized);
  loadBundleGraph('', Promise.resolve({ text: () => Promise.resolve(text) } as Response));
};

const waitForGraph = (bundleGraph: Awaited<ReturnType<typeof importBundleGraph>>) =>
  vi.waitFor(() => expect(bundleGraph.isWaitingForGraph).toBe(false), { timeout: 20_000 });

// The loader yields with a bare setTimeout; test helpers pass a delay
const yieldsOf = (setTimeoutSpy: { mock: { calls: unknown[][] } }) =>
  setTimeoutSpy.mock.calls.filter(([, delay]) => !delay).length;

describe('300k-entry bundle graph', () => {
  test('builds the graph over several tasks, each ending at the yield deadline: with each entry taking 1 ms, a 1,000-entry graph takes at least 50 tasks', async () => {
    const bundleGraph = await importBundleGraph();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now++);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    loadGraph(bundleGraph, createLinearGraph(1_000));
    await waitForGraph(bundleGraph);

    expect(yieldsOf(setTimeoutSpy)).toBeGreaterThanOrEqual(50);
  });

  test('finds every entry once loaded in slices: after loading 300k entries, dep-299998.js imports dep-299999.js', async () => {
    const bundleGraph = await importBundleGraph();

    loadGraph(bundleGraph, createLinearGraph(300_000));
    await waitForGraph(bundleGraph);

    expect(bundleGraph.getBundle('dep-299998.js')!.$deps$).toEqual([
      { $name$: 'dep-299999.js', $isStatic$: false },
    ]);
  }, 30_000);

  test('loads a small graph in one task: a 100-entry graph never yields', async () => {
    const bundleGraph = await importBundleGraph();
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    loadGraph(bundleGraph, createLinearGraph(100));
    await waitForGraph(bundleGraph);

    expect(yieldsOf(setTimeoutSpy)).toBe(0);
    expect(bundleGraph.getBundle('dep-98.js')!.$deps$).toEqual([
      { $name$: 'dep-99.js', $isStatic$: false },
    ]);
  });
});
