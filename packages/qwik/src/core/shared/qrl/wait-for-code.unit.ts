import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPlatform, setPlatform } from '../platform/platform';
import type { Container } from '../types';
import { whenCodeReady } from './wait-for-code';

describe('whenCodeReady', () => {
  const platform = getPlatform();

  afterEach(() => {
    setPlatform(platform);
    vi.useRealTimers();
  });

  it('joins a code load another run started: a second run reaching the same symbol starts once the import in flight settles', async () => {
    let arrive!: () => void;
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    setPlatform({ ...platform, importSymbol: () => arrived.then(() => () => {}) });
    const container = { element: {} } as unknown as Container;
    const startFromTotal = () => ({
      $roots$: [],
      $qrls$: [{ $chunk$: 'q-total.js', $symbol$: 's_total' }],
    });
    const runs: string[] = [];
    const onStall = () => runs.push('stalled');

    const first = whenCodeReady(container, startFromTotal(), () => runs.push('first'), onStall);
    const second = whenCodeReady(container, startFromTotal(), () => runs.push('second'), onStall);
    const runsWhileLoading = runs.slice();
    arrive();
    await Promise.all([first, second]);

    expect(runsWhileLoading).toEqual([]);
    expect(runs).toEqual(['first', 'second']);
  });

  it('keeps the imports in flight of each container apart: container B runs once its own import of s_count settles, while container A still loads its own', async () => {
    vi.useFakeTimers();
    let arriveInB!: () => void;
    const arrivedInB = new Promise<void>((resolve) => (arriveInB = resolve));
    const neverInA = new Promise<void>(() => {});
    const containerA = { element: {} } as unknown as Container;
    const containerB = { element: {} } as unknown as Container;
    setPlatform({
      ...platform,
      importSymbol: (element) =>
        (element === (containerA as any).element ? neverInA : arrivedInB).then(() => () => {}),
    });
    const startFromCount = () => ({
      $roots$: [],
      $qrls$: [{ $chunk$: 'q-count.js', $symbol$: 's_count' }],
    });
    const runs: string[] = [];
    const onStall = () => runs.push('stalled');

    whenCodeReady(containerA, startFromCount(), () => runs.push('A'), onStall);
    whenCodeReady(containerB, startFromCount(), () => runs.push('B'), onStall);
    arriveInB();
    await vi.advanceTimersByTimeAsync(0);

    expect(runs).toEqual(['B']);
  });

  describe('runs that need the same code', () => {
    const waitingOn = (symbol: string) => {
      let arrive!: () => void;
      const arrived = new Promise<void>((resolve) => (arrive = resolve));
      setPlatform({ ...platform, importSymbol: () => arrived.then(() => () => {}) });
      const container = { element: {} } as unknown as Container;
      const runs: string[] = [];
      const start = (name: string, restoring?: Promise<unknown>) =>
        whenCodeReady(
          container,
          {
            $roots$: [],
            $qrls$: [{ $chunk$: `q-${symbol}.js`, $symbol$: symbol }],
            $loads$: restoring ? [restoring] : undefined,
          },
          () => runs.push(name),
          () => runs.push(`${name} stalled`)
        );
      return { arrive, runs, start };
    };

    const held = () => {
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      return { released, release };
    };

    it('start in the order they asked for it: a run that joins the import starts after the run that began it, which still restores a computed', async () => {
      vi.useFakeTimers();
      const { arrive, runs, start } = waitingOn('s_price');
      const restoring = held();

      start('first', restoring.released);
      start('second');
      arrive();
      await vi.advanceTimersByTimeAsync(0);
      const runsOnceImported = runs.slice();
      restoring.release();
      await vi.advanceTimersByTimeAsync(0);

      expect(runsOnceImported).toEqual([]);
      expect(runs).toEqual(['first', 'second']);
    });

    it('keep that order among the runs that joined: a third run starts after the second, which still restores a computed', async () => {
      vi.useFakeTimers();
      const { arrive, runs, start } = waitingOn('s_tax');
      const restoring = held();

      start('first');
      start('second', restoring.released);
      start('third');
      arrive();
      await vi.advanceTimersByTimeAsync(0);
      const runsOnceImported = runs.slice();
      restoring.release();
      await vi.advanceTimersByTimeAsync(0);

      expect(runsOnceImported).toEqual(['first']);
      expect(runs).toEqual(['first', 'second', 'third']);
    });

    it('queue a run that asks once the import has arrived behind the runs still waiting: a third run starts after the second', async () => {
      vi.useFakeTimers();
      const { arrive, runs, start } = waitingOn('s_stock');
      const restoring = held();

      start('first', restoring.released);
      start('second');
      arrive();
      await vi.advanceTimersByTimeAsync(0);
      start('third');
      restoring.release();
      await vi.advanceTimersByTimeAsync(0);

      expect(runs).toEqual(['first', 'second', 'third']);
    });

    it('are done waiting once the last of them has started: a caller that awaits its wait and asks again runs at once', async () => {
      const { arrive, runs, start } = waitingOn('s_again');

      const first = start('first');
      arrive();
      await first;
      start('again');

      expect(runs).toEqual(['first', 'again']);
    });
  });
});
