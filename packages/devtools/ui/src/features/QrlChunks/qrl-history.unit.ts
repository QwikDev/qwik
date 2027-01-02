import { expect, test, vi } from 'vitest';
import { moduleTimingKey, MAX_TIMING_ENTRIES } from '@qwik.dev/devtools/kit';
import type { DevQrlSegment, QwikPerfEntryRemembered } from '@qwik.dev/devtools/kit';
import { createModuleTimings } from '../../runtime/module-timings';
import { historyPage, createHistoryIndex, historyKey, syncSession } from './qrl-history';

const row: DevQrlSegment = {
  source: 'cart.tsx',
  symbol: 'add',
  context: 'onClick$',
  chunk: 'src/cart.tsx_add.js',
};
const call = (id: number, start: number, duration: number): QwikPerfEntryRemembered => ({
  id,
  component: row.symbol,
  phase: 'csr',
  viteId: row.chunk,
  start,
  end: start + duration,
  duration,
});
const resource = (
  startTime: number,
  name = 'https://app.test/shop/' + row.chunk + '?token=private'
) =>
  ({
    name,
    startTime,
    responseStart: startTime + 5,
    responseEnd: startTime + 8,
    transferSize: 0,
    initiatorType: 'script',
  }) as PerformanceResourceTiming;

test('preserves resources per occurrence, strips app base and query, rejects unrelated paths and late entries', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 20);
  log.add(resource(0));
  log.add(resource(9));
  log.add(resource(0, 'https://outside.test/shop/' + row.chunk));
  log.add(resource(0, 'https://app.test/shop-other/' + row.chunk));
  expect(log.entries).toHaveLength(2);
  expect(log.entries[0]).toMatchObject({
    chunk: moduleTimingKey(row.chunk),
    start: 0,
    wait: 5,
    receive: 3,
    duration: 8,
    transferSize: 0,
  });
  expect(JSON.stringify(log.entries)).not.toContain('private');
  log.clear();
  log.add(resource(19));
  log.add(resource(21));
  expect(log.entries.map((e) => e.start)).toEqual([21]);
});

test('keeps downloads when an imported file bumps the URL timestamp', () => {
  const current = { ...row, version: 42 };
  const history = createHistoryIndex([current]);
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  const url = 'https://app.test/shop/' + row.chunk;
  log.add(resource(0, url + '?t=41'));
  log.add(resource(9, url));
  log.add(resource(18, url + '?t=42'));
  log.add(resource(27, url + '?t=43'));
  const view = history.update([], log.entries);
  expect(view.modules.get(row.chunk)?.map((event) => event.start)).toEqual([18, 27]);
  expect(view.rows.get(historyKey(current))?.download).toBe(16);
});

test('accumulates completed calls once, without guessing demand time or assigning nearby downloads to calls', () => {
  const history = createHistoryIndex([row]);
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  log.add(resource(0));
  const calls = [call(2, 10, 0), call(1, 5, 8)];
  const view = history.update(calls, log.entries);
  expect(view.rows.get(historyKey(row))).toMatchObject({
    execution: 8,
    average: 4,
    maximum: 8,
    download: 8,
  });
  const events = view.rows.get(historyKey(row))!.events;
  expect(events.map((e) => e.kind)).toEqual(['Download', 'Event', 'Event']);
  expect(events[1].download).toBeUndefined();
  expect(view).not.toHaveProperty('live');
  calls.push(call(3, 19, 4));
  log.add(resource(18));
  const next = history.update(calls, log.entries);
  expect(next.rows.get(historyKey(row))).toMatchObject({
    execution: 12,
    average: 4,
    maximum: 8,
    download: 16,
  });
  expect(next.rows.get(historyKey(row))!.events).toHaveLength(5);
});

test('shows async handler invocations without claiming an execution time', () => {
  const history = createHistoryIndex([row]);
  const summary = history
    .update([{ ...call(1, 2, 0), outcome: 'invoked' }], [])
    .rows.get(historyKey(row))!;
  expect(summary.events).toMatchObject([{ kind: 'Event', start: 2, end: 2, outcome: 'invoked' }]);
  expect(summary.events[0].execution).toBeUndefined();
  expect(summary.execution).toBeUndefined();
  expect(summary.average).toBeUndefined();
});

test('restores totals across detail eviction and continues to accumulate only new records', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  const downloads = MAX_TIMING_ENTRIES + 1;
  for (let i = 0; i < downloads; i++) {
    log.add(resource(i));
  }
  expect(log.entries.length).toBeLessThanOrEqual(MAX_TIMING_ENTRIES);
  expect(log.offset + log.entries.length).toBe(downloads);
  const history = createHistoryIndex([row], undefined, undefined, log);
  const totals = [{ ...call(2, 1, 4), callCount: 2, totalDuration: 14, maximumDuration: 10 }];
  const view = history.update([call(2, 1, 4)], log.entries, totals);
  expect(view.truncated).toBe(true);
  expect(view.rows.get(historyKey(row))).toMatchObject({
    execution: 14,
    average: 7,
    maximum: 10,
    download: downloads * 8,
  });
  const next = history.update([call(2, 1, 4), call(3, 5, 1)], log.entries);
  expect(next.rows.get(historyKey(row))).toMatchObject({ execution: 15, average: 5, maximum: 10 });
  expect(next.modules.get(row.chunk)?.[0].id).toBe('resource-0-' + log.offset);
  log.clear();
  expect(log.offset).toBe(0);
  expect(log.previous.size).toBe(0);
});

test('keeps shared requests at module scope and separates exact symbols, HMR and SSR', () => {
  const other = { ...row, symbol: 'remove' };
  const newer = { ...row, chunk: 'other.js', version: 42 };
  const history = createHistoryIndex([row, other, newer]);
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  log.add(resource(0));
  const view = history.update(
    [call(1, 0, 3), { ...call(2, 0, 1), viteId: newer.chunk }, { ...call(3, 4, 8), phase: 'ssr' }],
    log.entries
  );
  expect(view.rows.get(historyKey(row))!.events).toHaveLength(1);
  expect(view.rows.get(historyKey(row))!.execution).toBe(3);
  expect(view.rows.get(historyKey(newer))?.execution).toBeUndefined();
  expect(view.rows.get(historyKey(other))?.download).toBeUndefined();
  expect(view.rows.get(historyKey(row))?.download).toBeUndefined();
  expect(view.modules.get(row.chunk)).toHaveLength(1);
});

test('keeps page performance history across server replacement', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 300);
  const calls = Array.from({ length: 220 }, (_, i) => call(i, i, 1));
  syncSession('first', log);
  log.add(resource(0));
  syncSession('first', log);
  const history = createHistoryIndex([row]);
  const events = history.update(calls, log.entries).rows.get(historyKey(row))!.events;
  expect(events.filter((event) => event.kind === 'Event')).toHaveLength(220);
  syncSession('second', log);
  const fresh = createHistoryIndex([row], undefined, undefined, log);
  const recent = call(221, log.sessionStart!, 1);
  expect(
    fresh
      .update([...calls, recent], [])
      .rows.get(historyKey(row))
      ?.events.map((e) => e.id)
  ).toEqual(['call-221']);
  expect(log.entries).toHaveLength(0);
  expect(calls).toHaveLength(220);
});

test('keeps failed invocations visible without including them in successful call totals', () => {
  const history = createHistoryIndex([row]);
  const calls = [call(1, 0, 2), { ...call(2, 2, 8), outcome: 'rejected' as const }];
  const view = history.update(calls, []);
  expect(view.rows.get(historyKey(row))!.events[1].outcome).toBe('rejected');
  expect(view.rows.get(historyKey(row))).toMatchObject({ execution: 2, average: 2, maximum: 2 });
});

test('locates an old invocation across pages even after another burst of renders', () => {
  const events = Array.from({ length: 45 }, (_, i) => ({ id: 'call-' + i }));
  expect(historyPage(events, 0, 20, 'call-1').current).toBe(2);
  expect(historyPage(events, 0, 20, 'call-1').visible.map((e) => e.id)).toContain('call-1');
  expect(historyPage(events, 0, 20, 'call-44').visible[0].id).toBe('call-44');
  expect(historyPage([], 1, 20).current).toBe(0);
});

test('accepts an unversioned request after refresh only for a confirmed new module', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  log.add(resource(1));
  const edited = { ...row, version: 42 };
  const read = (loaded?: Map<string, number>) =>
    createHistoryIndex([edited], loaded).update([], log.entries).rows.get(historyKey(edited))
      ?.download;
  expect(read()).toBeUndefined();
  expect(read(new Map([[row.chunk, 41]]))).toBeUndefined();
  expect(read(new Map([[row.chunk, 42]]))).toBe(8);
});

test('shows a server snapshot only on its exact component and keeps client totals independent', () => {
  const component = { ...row, source: 'src/cart.tsx', context: 'component$' };
  const server = { ...call(1, 30, 12), phase: 'ssr' as const, viteId: 'src/cart.tsx_add' };
  const other = { ...component, source: 'lib/cart.tsx', chunk: 'lib/cart.tsx_add.js' };
  const history = createHistoryIndex([component, other], undefined, [server]);
  const view = history.update([call(2, 0, 3), call(3, 5, 1)], []);
  const summary = view.rows.get(historyKey(component))!;
  expect(summary).toMatchObject({ serverRender: 12, execution: 4, average: 2, maximum: 3 });
  expect(summary.events.map((event) => event.kind)).toEqual(['Render', 'Render']);
  expect(view.rows.get(historyKey(other))?.serverRender).toBeUndefined();
  expect(view).not.toHaveProperty('ssr');
});

test('ignores stale, ambiguous or invalid server snapshots and never assigns one to a hook or event', () => {
  const component = { ...row, context: 'component$' };
  const server = { ...call(1, 0, 0), phase: 'ssr' as const, viteId: 'cart.tsx_add' };
  const read = (rows: DevQrlSegment[], entry: QwikPerfEntryRemembered = server) =>
    createHistoryIndex(rows, undefined, [entry]).update([], []).rows.get(historyKey(rows[0]))
      ?.serverRender;
  expect(read([component])).toBe(0);
  expect(read([component, { ...component, chunk: 'other.js' }])).toBeUndefined();
  expect(read([{ ...component, version: 42 }])).toBeUndefined();
  expect(read([row])).toBeUndefined();
  expect(read([{ ...row, context: 'useTask$' }])).toBeUndefined();
  expect(read([component], { ...server, component: 'remove' })).toBeUndefined();
  expect(read([component], { ...server, phase: 'csr' })).toBeUndefined();
  expect(read([component], { ...server, duration: NaN })).toBeUndefined();
  expect(read([component], { ...server, duration: -1 })).toBeUndefined();
});

test('replays only changed modules after an HMR snapshot, including calls received before it', () => {
  const stable = { ...row, symbol: 'pay', chunk: 'pay.js' };
  const changed = { ...row, version: 42 };
  const history = createHistoryIndex([stable, row]);
  const readDuration = vi.fn(() => 3);
  const calls = [
    {
      ...call(1, 0, 3),
      viteId: stable.chunk,
      component: stable.symbol,
      get duration() {
        return readDuration();
      },
    },
    call(2, 4, 2),
    { ...call(3, 7, 5), version: 42 },
  ];
  const resources = [
    { chunk: moduleTimingKey(stable.chunk), version: 0, start: 0, duration: 1 },
    { chunk: moduleTimingKey(row.chunk), version: 0, start: 0, duration: 2 },
    { chunk: moduleTimingKey(row.chunk), version: 42, start: 3, duration: 3 },
  ];
  const initial = history.update(calls, resources);
  const summary = initial.rows.get(historyKey(stable));
  const downloads = initial.modules.get(stable.chunk);
  const revision = history.revision;
  readDuration.mockClear();
  history.reconcile([{ ...row }, { ...stable }]);
  expect(history.revision).toBe(revision);
  history.reconcile([changed, { ...stable }]);
  const view = history.update(calls, resources);
  expect(view.rows.get(historyKey(stable))).toBe(summary);
  expect(view.modules.get(stable.chunk)).toBe(downloads);
  expect(readDuration).not.toHaveBeenCalled();
  expect(view.rows.get(historyKey(changed))).toMatchObject({
    execution: 5,
    average: 5,
    maximum: 5,
    download: 3,
    events: [{ id: 'resource-0-2' }, { id: 'call-3' }],
  });
  history.reconcile([stable]);
  expect(view.rows.has(historyKey(row))).toBe(false);
  expect(view.modules.has(row.chunk)).toBe(false);
  calls.push({ ...call(4, 15, 1), version: 42 });
  history.update(calls, resources);
  history.reconcile([stable, changed]);
  expect(view.rows.get(historyKey(changed))).toMatchObject({
    execution: 6,
    average: 3,
    maximum: 5,
  });
});

test('reassigns shared downloads without double counting evicted history or later calls', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  log.offset = 2;
  log.previous.set(moduleTimingKey(row.chunk), new Map([[0, 12]]));
  log.add(resource(0));
  const calls = [call(2, 9, 2)];
  const history = createHistoryIndex([], undefined, undefined, log);
  const view = history.update(calls, log.entries, [
    { ...calls[0], callCount: 2, totalDuration: 5, maximumDuration: 3 },
  ]);
  calls.push(call(3, 12, 4));
  history.update(calls, log.entries);
  history.reconcile([row, { ...row, symbol: 'remove' }]);
  expect(view.modules.get(row.chunk)).toHaveLength(1);
  expect(view.rows.get(historyKey(row))?.download).toBeUndefined();
  history.reconcile([{ ...row, timingUnavailable: true }]);
  expect(view.rows.get(historyKey(row))).toMatchObject({
    execution: 9,
    maximum: 4,
    average: 3,
    download: 20,
    timingUnavailable: true,
    events: [{ id: 'resource-0-2' }, { id: 'call-2' }, { id: 'call-3' }],
  });
});

test('reconciles ambiguous server ownership and confirmed bare module versions', () => {
  const component = { ...row, context: 'component$', version: 42 };
  const bareModules = new Map<string, number>();
  const history = createHistoryIndex([component], bareModules, [
    { ...call(1, 0, 9), phase: 'ssr', version: 42, viteId: 'cart.tsx_add' },
  ]);
  const view = history.update(
    [],
    [{ chunk: moduleTimingKey(row.chunk), version: 0, start: 0, duration: 5 }]
  );
  const key = historyKey(component);
  expect(view.rows.get(key)?.serverRender).toBe(9);
  expect(view.rows.get(key)?.download).toBeUndefined();
  history.reconcile([component, { ...component, chunk: 'other.js' }]);
  expect(view.rows.get(key)?.serverRender).toBeUndefined();
  bareModules.set(row.chunk, 42);
  history.reconcile([component]);
  expect(view.rows.get(key)).toMatchObject({ serverRender: 9, download: 5 });
  history.reconcile([{ ...component, version: 43 }]);
  expect(view.rows.get(key)?.serverRender).toBeUndefined();
  expect(view.rows.get(key)?.download).toBeUndefined();
});

test('a new download after clear has a different history ID', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  const read = () => {
    log.add(resource(0));
    return createHistoryIndex([row], undefined, undefined, log)
      .update([], log.entries)
      .modules.get(row.chunk)![0].id;
  };
  const first = read();
  log.clear();
  expect(read()).not.toBe(first);
});

test('limits a runtime timing notice to the non-callable module version', () => {
  const unavailable = new Map([[row.chunk, 2]]);
  for (const version of [2, 3]) {
    const segment = { ...row, version };
    const index = createHistoryIndex([segment], undefined, undefined, undefined, unavailable);
    expect(!!index.update([], []).rows.get(historyKey(segment))?.timingUnavailable).toBe(
      version === 2
    );
  }
});

test('shows execution eviction after restart without adding lifetime totals', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 10);
  syncSession('one', log);
  syncSession('two', log);
  const history = createHistoryIndex([row], undefined, undefined, log);
  const view = history.update(
    [call(3, log.sessionStart!, 2)],
    [],
    [{ ...call(3, 0, 2), totalDuration: 99 }]
  );
  expect(view.truncated).toBe(true);
  expect(view.rows.get(historyKey(row))?.execution).toBe(2);
});

test('restores post-clear totals after restart without attributing the old server snapshot', () => {
  const component = { ...row, context: 'component$' };
  const log = createModuleTimings('https://app.test', '/shop/', () => 10);
  syncSession('one', log);
  syncSession('two', log);
  log.clear();
  const server = { ...call(1, 0, 9), phase: 'ssr' as const, viteId: 'cart.tsx_add' };
  const history = createHistoryIndex([component], undefined, [server], log);
  const view = history.update(
    [call(3, 11, 2)],
    [],
    [{ ...call(3, 11, 2), callCount: 3, totalDuration: 9, maximumDuration: 4 }]
  );
  expect(view.rows.get(historyKey(component))).toMatchObject({
    execution: 9,
    average: 3,
    maximum: 4,
  });
  expect(view.rows.get(historyKey(component))?.serverRender).toBeUndefined();
});

test('retains all matching import timestamps after downloads leave the history', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  for (let i = 0; i <= MAX_TIMING_ENTRIES; i++) {
    log.add(resource(i, 'https://app.test/shop/' + row.chunk + '?t=' + (i + 1)));
  }
  for (const version of [1, 3]) {
    const current = { ...row, version };
    const view = createHistoryIndex([current], undefined, undefined, log).update([], log.entries);
    expect(view.rows.get(historyKey(current))?.download).toBe(
      (MAX_TIMING_ENTRIES + 2 - version) * 8
    );
  }
});
