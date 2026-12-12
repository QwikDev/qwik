import { expect, test, vi } from 'vitest';
import type {
  DevQrlSegment,
  QwikPerfEntryRemembered,
  QwikPerfStoreRemembered,
} from '@qwik.dev/devtools/kit';
import { createModuleTimings } from '../../runtime/module-timings';
import {
  historyPage,
  createHistoryIndex,
  historyKey,
  syncSession,
  executionTiming,
} from './qrl-history';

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
    chunk: row.chunk,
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
    total: undefined,
  });
  expect(view.live.map((e) => e.kind)).toEqual(['Event', 'Event']);
  expect(view.live[0].download).toBeUndefined();
  calls.push(call(3, 19, 4));
  log.add(resource(18));
  const next = history.update(calls, log.entries);
  expect(next.rows.get(historyKey(row))).toMatchObject({
    execution: 12,
    average: 4,
    maximum: 8,
    download: 16,
  });
  expect(next.live).toHaveLength(3);
  expect(next.rows.get(historyKey(row))!.events).toHaveLength(5);
  expect(executionTiming(call(1, 12, 4), { demand: 2, responseEnd: 10 })).toMatchObject({
    preparation: 2,
    total: 14,
  });
  expect(executionTiming(call(1, 12, 4), { demand: 17, responseEnd: 19 }).total).toBeUndefined();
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
  expect(view.live).toHaveLength(1);
  expect(view.rows.get(historyKey(row))!.execution).toBe(3);
  expect(view.rows.get(historyKey(newer))?.execution).toBeUndefined();
  expect(view.rows.get(historyKey(other))?.download).toBeUndefined();
  expect(view.rows.get(historyKey(row))?.download).toBeUndefined();
  expect(view.modules.get(row.chunk)).toHaveLength(1);
});

test('keeps all history in memory, clearing on server replacement but not reconnect', () => {
  const log = createModuleTimings('https://app.test', '/shop/', () => 0);
  const calls = Array.from({ length: 220 }, (_, i) => call(i, i, 1));
  const perf: QwikPerfStoreRemembered = {
    ssr: [],
    csr: [],
    executions: calls,
    clear: vi.fn(() => {
      calls.length = 0;
    }),
  };
  syncSession('first', perf, log);
  log.add(resource(0));
  syncSession('first', perf, log);
  const history = createHistoryIndex([row]);
  expect(history.update(calls, log.entries).live).toHaveLength(220);
  syncSession('second', perf, log);
  expect(perf.clear).toHaveBeenCalledOnce();
  expect(log.entries).toHaveLength(0);
  expect(calls).toHaveLength(0);
});

test('keeps failed invocations visible without including them in successful call totals', () => {
  const history = createHistoryIndex([row]);
  const calls = [call(1, 0, 2), { ...call(2, 2, 8), outcome: 'rejected' as const }];
  const view = history.update(calls, []);
  expect(view.live).toHaveLength(2);
  expect(view.rows.get(historyKey(row))).toMatchObject({ execution: 2, average: 2, maximum: 2 });
});

test('locates an old invocation across pages even after another burst of renders', () => {
  const events = Array.from({ length: 45 }, (_, i) => ({ id: 'call-' + i }));
  expect(historyPage(events, 0, 20, 'call-1').current).toBe(2);
  expect(historyPage(events, 0, 20, 'call-1').visible.map((e) => e.id)).toContain('call-1');
  expect(historyPage(events, 0, 20, 'call-44').visible[0].id).toBe('call-44');
  expect(historyPage([], 1, 20).current).toBe(0);
});

test('only aggregates end-to-end timing while every successful call has a confirmed start', () => {
  const calls = [
    { ...call(1, 6, 2), origin: { demand: 1 } },
    { ...call(2, 12, 4), origin: { demand: 10 } },
  ];
  const index = createHistoryIndex([row]);
  expect(index.update(calls, []).rows.get(historyKey(row))?.total).toBe(13);
  expect(
    index.update([...calls, call(3, 18, 4)], []).rows.get(historyKey(row))?.total
  ).toBeUndefined();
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
