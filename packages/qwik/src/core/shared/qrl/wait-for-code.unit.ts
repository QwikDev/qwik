import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPlatform, setPlatform } from '../platform/platform';
import { isPromise } from '../utils/promises';
import type { Container } from '../types';
import type { FoundQrl } from './reachable-code';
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
      const start = (name: string, restoring?: Promise<unknown>, isRender?: boolean) =>
        whenCodeReady(
          container,
          {
            $roots$: [],
            $qrls$: [{ $chunk$: `q-${symbol}.js`, $symbol$: symbol }],
            $loads$: restoring ? [restoring] : undefined,
          },
          () => runs.push(name),
          () => runs.push(`${name} stalled`),
          isRender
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

    it('keep click order when they share a live QRL still loading: the first run, also waiting for its own chunk, starts before the second', async () => {
      vi.useFakeTimers();
      const shared = held();
      const own = held();
      const container = {} as Container;
      const runs: string[] = [];
      const live = {
        $chunk$: 'q-shared.js',
        $symbol$: 's_shared',
        $qrl$: { resolve: () => shared.released },
      } as unknown as FoundQrl;
      const click = (name: string, ownLoad?: Promise<unknown>) =>
        whenCodeReady(
          container,
          { $roots$: [], $qrls$: [live], $own$: ownLoad },
          () => runs.push(name),
          () => runs.push(`${name} stalled`)
        );

      click('first', own.released);
      click('second');
      shared.release();
      await vi.advanceTimersByTimeAsync(0);
      const runsOnceShared = runs.slice();
      own.release();
      await vi.advanceTimersByTimeAsync(0);

      expect(runsOnceShared).toEqual([]);
      expect(runs).toEqual(['first', 'second']);
    });

    it('never hold a DOM update back: a render starts once the import has arrived, while an earlier run still restores a computed', async () => {
      vi.useFakeTimers();
      const { arrive, runs, start } = waitingOn('s_shown');
      const restoring = held();

      start('handler', restoring.released);
      start('render', undefined, true);
      arrive();
      await vi.advanceTimersByTimeAsync(0);
      const runsOnceImported = runs.slice();
      restoring.release();
      await vi.advanceTimersByTimeAsync(0);

      expect(runsOnceImported).toEqual(['render']);
      expect(runs).toEqual(['render', 'handler']);
    });

    it('never keep two DOM updates asking in turn: two renders that ask again after their wait both run at once the second time', async () => {
      const { arrive, start } = waitingOn('s_twice');
      const asksUntilRunAtOnce = async (name: string) => {
        for (let asks = 1; asks <= 20; asks++) {
          const waiting = start(name, undefined, true);
          if (!isPromise(waiting)) {
            return asks;
          }
          await waiting;
        }
        return Infinity;
      };

      const asked = Promise.all([asksUntilRunAtOnce('a'), asksUntilRunAtOnce('b')]);
      arrive();

      expect(await asked).toEqual([2, 2]);
    });
  });

  describe('code a wait gave up on', () => {
    const asking = (found: { $chunk$: string; $symbol$: string; $qrl$?: unknown }) => {
      setPlatform({ ...platform, importSymbol: () => new Promise(() => {}) });
      const container = { element: {} } as unknown as Container;
      const runs: string[] = [];
      const start = (name: string, isDomUpdate?: boolean) =>
        whenCodeReady(
          container,
          { $roots$: [], $qrls$: [found as any] },
          () => runs.push(name),
          () => runs.push(`${name} stalled`),
          isDomUpdate
        );
      return { runs, start };
    };

    it('is not waited for again by a DOM update: a render asking for s_total after a click stalled on it runs at once', async () => {
      vi.useFakeTimers();
      const { runs, start } = asking({ $chunk$: 'q-total.js', $symbol$: 's_total' });

      start('click');
      await vi.advanceTimersByTimeAsync(10_000);
      start('render', true);

      expect(runs).toEqual(['click stalled', 'render']);
    });

    it('is not asked for again by a DOM update when a live QRL holds it: a second render holding an unresolved QRL runs at once, after 1 resolve', async () => {
      vi.useFakeTimers();
      const made = { resolved: false, resolve: vi.fn(() => new Promise(() => {})) };
      const { runs, start } = asking({ $chunk$: 'q-made.js', $symbol$: 's_made', $qrl$: made });

      start('first render', true);
      await vi.advanceTimersByTimeAsync(10_000);
      start('second render', true);

      expect(runs).toEqual(['first render stalled', 'second render']);
      expect(made.resolve).toHaveBeenCalledTimes(1);
    });

    it('is still waited for by a handler: a click asking for s_total after a render stalled on it does not start', async () => {
      vi.useFakeTimers();
      const { runs, start } = asking({ $chunk$: 'q-total.js', $symbol$: 's_total' });

      start('render', true);
      await vi.advanceTimersByTimeAsync(10_000);
      start('click');
      await vi.advanceTimersByTimeAsync(1000);

      expect(runs).toEqual(['render stalled']);
    });
  });
});
