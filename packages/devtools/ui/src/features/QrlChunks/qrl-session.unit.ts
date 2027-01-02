import {
  DEVTOOLS_MESSAGES,
  type DevQrlSnapshot,
  type PageDataSource,
} from '@qwik.dev/devtools/kit';
import { describe, expect, test, vi } from 'vitest';
import { createModuleTimings } from '../../runtime/module-timings';
import { historyKey, type HistoryView } from './qrl-history';
import { clearPageHistory, watchHistory, watchQrlSegments } from './qrl-session';

describe('QRL Chunks development session', () => {
  test('coalesces bursts, reconnects and drops listeners on exit', async () => {
    const handlers = new Map<string, (revision?: number) => void>();
    const hot = {
      on: (name: string, handler: (revision?: number) => void) => handlers.set(name, handler),
      off: (name: string) => handlers.delete(name),
      send: vi.fn(),
    };
    const first = Promise.withResolvers<DevQrlSnapshot>();
    const read = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ revision: 2, rows: [] })
      .mockResolvedValueOnce({ revision: 0, rows: [] });
    const update = vi.fn();
    const stop = watchQrlSegments(hot, read, update);
    const changed = handlers.get(DEVTOOLS_MESSAGES.events.qrlSegments)!;
    changed(1);
    changed(2);
    changed(2);
    expect(read).toHaveBeenCalledTimes(1);
    first.resolve({ revision: 1, rows: [] });
    await first.promise;
    await Promise.resolve();
    changed(2);
    expect(read).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith({ revision: 2, rows: [] });
    handlers.get('vite:ws:disconnect')!();
    expect(update).toHaveBeenLastCalledWith(undefined);
    expect(handlers.get('vite:ws:connect')!()).toBeUndefined();
    await Promise.resolve();
    expect(update).toHaveBeenLastCalledWith({ revision: 0, rows: [] });
    stop();
    expect(handlers.size).toBe(0);
  });
});

test('keeps one page subscription across revisions and resets on clear or a new server', async () => {
  const row = { source: 'cart.tsx', symbol: 'add', context: 'component$', chunk: 'cart.js' };
  const snapshot = { sessionId: 'a', revision: 1, rows: [row] };
  const call = {
    id: 1,
    component: 'add',
    viteId: row.chunk,
    phase: 'csr' as const,
    duration: 5,
    start: 0,
    end: 5,
  };
  const perf = {
    generation: 0,
    availabilityRevision: 0,
    unavailableModules: new Map<string, number>(),
    executions: [call],
    ssr: [{ ...call, phase: 'ssr', viteId: row.source + '_' + row.symbol, duration: 7 }],
    csr: [],
    clear: vi.fn(() => {
      perf.generation++;
      perf.executions.length = 0;
    }),
  };
  const moduleTimings = createModuleTimings('https://app.test', '/', () => 10);
  const unsubscribe = vi.fn();
  const subscribe = vi.fn(() => unsubscribe);
  const source = {
    readPerfData: async () => perf,
    readPreloadStore: async () => ({ moduleTimings }),
    subscribeTimingUpdates: subscribe,
  } as unknown as PageDataSource;
  const publish = vi.fn<(view: HistoryView) => void>();
  const watcher = watchHistory(source, publish);
  let runFrame: () => Promise<void>;
  vi.stubGlobal('requestAnimationFrame', (callback: typeof runFrame) => {
    runFrame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const frame = async () => {
    await runFrame();
    return publish.mock.lastCall![0].rows.get(historyKey(row));
  };
  try {
    watcher.setSnapshot(snapshot);
    const first = await frame();
    expect(first?.execution).toBe(5);
    expect(first?.serverRender).toBe(7);
    watcher.setSnapshot({
      ...snapshot,
      revision: 2,
      rows: [{ ...row }, { ...row, chunk: 'other.js' }],
    });
    expect(await frame()).toBe(first);
    expect(subscribe).toHaveBeenCalledOnce();
    expect(unsubscribe).not.toHaveBeenCalled();
    perf.unavailableModules.set(row.chunk, 0);
    perf.availabilityRevision++;
    watcher.refresh();
    expect((await frame())?.timingUnavailable).toBe(true);
    perf.unavailableModules.clear();
    perf.availabilityRevision++;
    watcher.refresh();
    expect((await frame())?.timingUnavailable).toBeFalsy();
    await clearPageHistory(source);
    watcher.refresh();
    expect((await frame())?.events).toHaveLength(0);
    perf.executions.push(call);
    watcher.setSnapshot(undefined);
    expect(unsubscribe).toHaveBeenCalledOnce();
    watcher.setSnapshot(snapshot);
    expect((await frame())?.execution).toBe(5);
    expect(perf.clear).toHaveBeenCalledOnce();
    watcher.setSnapshot({ ...snapshot, sessionId: 'b' });
    const restarted = await frame();
    expect(restarted?.events).toHaveLength(0);
    expect(restarted?.serverRender).toBeUndefined();
    expect(perf.clear).toHaveBeenCalledOnce();
    expect(perf.executions).toEqual([call]);
    await clearPageHistory(source);
    watcher.refresh();
    expect((await frame())?.serverRender).toBeUndefined();
    watcher.refresh();
    const count = publish.mock.calls.length;
    const pending = runFrame!();
    watcher.stop();
    await pending;
    expect(publish).toHaveBeenCalledTimes(count);
    expect(unsubscribe).toHaveBeenCalledTimes(subscribe.mock.calls.length);
  } finally {
    watcher.stop();
    vi.unstubAllGlobals();
  }
});

test('a failed read keeps the queued revision and stops after a failed follow-up', async () => {
  const handlers = new Map<string, (revision?: number) => void>();
  const hot = {
    on: (name: string, fn: (revision?: number) => void) => handlers.set(name, fn),
    send: vi.fn(),
  };
  const read = vi.fn().mockRejectedValue(new Error('failed'));
  const update = vi.fn();
  const stop = watchQrlSegments(hot, read, update);
  const changed = handlers.get(DEVTOOLS_MESSAGES.events.qrlSegments)!;
  changed(2);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(read).toHaveBeenCalledTimes(2);
  expect(update).toHaveBeenLastCalledWith(undefined);
  read.mockResolvedValueOnce({ revision: 3, rows: [] });
  changed(3);
  await Promise.resolve();
  expect(update).toHaveBeenLastCalledWith({ revision: 3, rows: [] });
  stop();
});
