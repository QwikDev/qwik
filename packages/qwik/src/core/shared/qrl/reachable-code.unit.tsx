import {
  $,
  component$,
  createComputed$,
  createContextId,
  useComputed$,
  useContextProvider,
  useSignal,
  useStore,
  useTask$,
} from '@qwik.dev/core';
import { ssrRenderToDom } from '@qwik.dev/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DomContainer } from '../../client/dom-container';
import type { PreloaderGlobal } from '../../preloader/bridge';
import { getPageState } from '../serdes/page-state';
import { qrlCaptureRootIds } from './capture-deltas';
import { findReachableCode, markLoaded, startFromValues, type FoundQrl } from './reachable-code';

const clickRoots = (button: Element): number[] => {
  const handler = button.getAttribute('q-e:click')!;
  const roots = qrlCaptureRootIds(handler.slice(handler.lastIndexOf('#') + 1));
  const items = button.getAttribute('q:ps') ?? button.getAttribute('q:p');
  if (items) {
    roots.push(...items.split(' ').map(Number));
  }
  return roots;
};

const searchClick = async (jsx: any, selector = 'button') => {
  const { container, document } = await ssrRenderToDom(jsx);
  const roots = clickRoots(document.querySelector(selector)!);
  const code = findReachableCode(container as DomContainer, roots);
  return { container, document, code, roots };
};

const symbolsOf = (code: { $logic$: { $symbol$: string }[] }) =>
  code.$logic$.map((q) => q.$symbol$);

describe('server-written state', () => {
  afterEach(() => {
    delete (globalThis as PreloaderGlobal).qChunkInGraph;
  });

  describe('roots', () => {
    it('follows the roots a server-written handler captures: a handler capturing store lists the function of the computed inside store', async () => {
      const Cart = component$(() => {
        const count = useSignal(1);
        const store = useStore({ total: useComputed$(() => count.value * 2) });
        return <button onClick$={() => console.warn(store.total.value)}>total</button>;
      });

      const { code } = await searchClick(<Cart />);

      expect(symbolsOf(code).some((s) => s.includes('useComputed'))).toBe(true);
    });
  });

  describe('subscribers', () => {
    it('follows a task subscribed to a signal it reaches: a handler capturing count lists the task tracking count', async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        useTask$(({ track }) => {
          track(count);
        });
        return <button onClick$={() => count.value++}>+</button>;
      });

      const { code } = await searchClick(<Counter />);

      expect(symbolsOf(code).some((s) => s.includes('useTask'))).toBe(true);
    });

    it('follows a computed subscribed to a store field it reaches: a handler capturing store lists total, subscribed to store.rows[0].qty', async () => {
      const Cart = component$(() => {
        const store = useStore({ rows: [{ qty: 1 }] });
        const total = useComputed$(() => store.rows[0].qty * 10);
        return (
          <>
            <button onClick$={() => store.rows[0].qty++}>+</button>
            <p>{total.value > 10 ? 'many' : 'few'}</p>
          </>
        );
      });

      const { code } = await searchClick(<Cart />);

      expect(symbolsOf(code).some((s) => s.includes('total_useComputed'))).toBe(true);
    });

    it('lists a subscribed component as a render function, not as logic: a handler capturing open lists Panel render chunk', async () => {
      const Panel = component$((props: { open: { value: boolean } }) => {
        if (!props.open.value) {
          return <p>closed</p>;
        }
        return <p>open</p>;
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <>
            <button onClick$={() => (open.value = !open.value)}>toggle</button>
            <Panel open={open} />
          </>
        );
      });

      const { code } = await searchClick(<App />);

      expect(code.$renderChunks$.length).toBeGreaterThan(0);
      expect(symbolsOf(code).some((s) => s.includes('Panel_component'))).toBe(false);
    });

    it('lists a render chunk once however many components share it: three Badges subscribed to count list 1 render chunk', async () => {
      const Badge = component$((props: { count: { value: number } }) =>
        props.count.value > 9 ? <b>many</b> : <b>few</b>
      );
      const Cart = component$(() => {
        const count = useSignal(1);
        return (
          <>
            <button onClick$={() => count.value++}>add</button>
            <Badge count={count} />
            <Badge count={count} />
            <Badge count={count} />
          </>
        );
      });

      const { code } = await searchClick(<Cart />);

      expect(code.$renderChunks$).toHaveLength(1);
    });
  });

  describe('the bundle graph', () => {
    const App = component$(() => {
      const total = useComputed$(() => 2);
      return <button onClick$={() => $(() => console.warn(total.value))()}>save</button>;
    });

    it('adds the QRL chunks the code can make, handlers left out: a handler calling $(() => save()) lists save chunk, not a child onClick$ chunk', async () => {
      (globalThis as PreloaderGlobal).qChunkInGraph = (name) =>
        name === 'mock-chunk'
          ? { kind: 1, qrlChunks: ['save.js', 'child-click.js'] }
          : name === 'save.js'
            ? { kind: 2, qrlChunks: [] }
            : name === 'child-click.js'
              ? { kind: 1, qrlChunks: [] }
              : null;

      const { code } = await searchClick(<App />);

      expect(code.$logicChunks$).toContain('save.js');
      expect(code.$logicChunks$).not.toContain('child-click.js');
    });

    it("counts a chunk holding logic and a render function as logic: the 'single' strategy's one chunk is logic", async () => {
      (globalThis as PreloaderGlobal).qChunkInGraph = (name) =>
        name === 'mock-chunk' ? { kind: 1, qrlChunks: [] } : null;
      const Panel = component$((props: { open: { value: boolean } }) =>
        props.open.value ? <p>open</p> : <p>closed</p>
      );
      const Toggle = component$(() => {
        const open = useSignal(false);
        return (
          <>
            <button onClick$={() => (open.value = !open.value)}>toggle</button>
            <Panel open={open} />
          </>
        );
      });

      const { code } = await searchClick(<Toggle />);

      expect(code.$renderChunks$).toEqual([]);
      expect(symbolsOf(code).some((s) => s.includes('Panel_component'))).toBe(true);
    });

    it("leaves subscribed components out when asked to: under the 'single' strategy, a search from count lists no Badge", async () => {
      (globalThis as PreloaderGlobal).qChunkInGraph = (name) =>
        name === 'mock-chunk' ? { kind: 1, qrlChunks: [] } : null;
      const Badge = component$((props: { count: { value: number } }) =>
        props.count.value > 9 ? <b>many</b> : <b>few</b>
      );
      const Cart = component$(() => {
        const count = useSignal(1);
        return (
          <>
            <button onClick$={() => count.value++}>add</button>
            <Badge count={count} />
          </>
        );
      });
      const { container, roots } = await searchClick(<Cart />);

      const code = findReachableCode(container as DomContainer, roots, [], false);

      expect(code.$renderChunks$).toEqual([]);
      expect(symbolsOf(code).some((s) => s.includes('Badge_component'))).toBe(false);
    });

    it("lists only a QRL's own chunk before the bundle graph loads: a handler capturing total lists total's chunk alone", async () => {
      const { code } = await searchClick(<App />);

      expect(code.$logicChunks$).toEqual([]);
      expect(symbolsOf(code).some((s) => s.includes('useComputed'))).toBe(true);
    });
  });

  describe('memory', () => {
    it('reads each root once: a second search from the same handler reads no root and lists the same chunks', async () => {
      const Cart = component$(() => {
        const count = useSignal(1);
        const store = useStore({ total: useComputed$(() => count.value * 2) });
        return <button onClick$={() => console.warn(store.total.value)}>total</button>;
      });
      const { container, code, roots } = await searchClick(<Cart />);
      const cursor = getPageState(container)!.$cursor$;
      const open = vi.spyOn(cursor, '$open$');

      const again = findReachableCode(container as DomContainer, roots);

      expect(open).not.toHaveBeenCalled();
      expect(again).toEqual(code);
    });

    describe('state whose code is loaded', () => {
      const Badge = component$((props: { count: { value: number } }) =>
        props.count.value > 9 ? <b>many</b> : <b>few</b>
      );
      const Cart = component$(() => {
        const count = useSignal(1);
        const store = useStore({ total: useComputed$(() => count.value * 2) });
        return (
          <>
            <button onClick$={() => console.warn(count.value++, store.total.value)}>add</button>
            <Badge count={count} />
          </>
        );
      });

      it("is walked no more: once a handler's search is marked loaded, the same search lists nothing", async () => {
        const { container, code, roots } = await searchClick(<Cart />);
        markLoaded(container as DomContainer, code, true);

        const again = findReachableCode(container as DomContainer, roots);

        expect(symbolsOf(code).some((s) => s.includes('useComputed'))).toBe(true);
        expect(symbolsOf(again)).toEqual([]);
        expect(again.$renderChunks$).toEqual([]);
      });

      it("is walked again for a handler when only a DOM update searched it: the handler's search still lists Badge's render chunk", async () => {
        const { container, roots } = await searchClick(<Cart />);
        const forUpdate = findReachableCode(container as DomContainer, roots, [], false);
        markLoaded(container as DomContainer, forUpdate, false);

        const forHandler = findReachableCode(container as DomContainer, roots);
        const forUpdateAgain = findReachableCode(container as DomContainer, roots, [], false);

        expect(forHandler.$renderChunks$).toHaveLength(1);
        expect(symbolsOf(forUpdateAgain)).toEqual([]);
      });

      it('is walked once more when the bundle graph arrives after it was marked: the next search lists the chunk total can make, the one after lists nothing', async () => {
        const { container, code, roots } = await searchClick(<Cart />);
        markLoaded(container as DomContainer, code, true);
        (globalThis as PreloaderGlobal).qChunkInGraph = (name) =>
          name === 'mock-chunk' ? { kind: 2, qrlChunks: ['made.js'] } : null;

        const withTheGraph = findReachableCode(container as DomContainer, roots);
        markLoaded(container as DomContainer, withTheGraph, true);
        const again = findReachableCode(container as DomContainer, roots);

        expect(withTheGraph.$logicChunks$).toEqual(['made.js']);
        expect(symbolsOf(again)).toEqual([]);
      });
    });

    it('drops the page state of a destroyed container: after $destroy$, Cart has none', async () => {
      const Cart = component$(() => {
        const count = useSignal(1);
        return <button onClick$={() => count.value++}>add</button>;
      });
      const { container } = await ssrRenderToDom(<Cart />);

      (container as DomContainer).$destroy$();

      expect(getPageState(container)).toBeUndefined();
    });
  });
});

const restoreEvery = (container: DomContainer) => {
  const state = (container as any).$stateData$ as unknown[];
  for (let i = 0; i < state.length; i++) {
    void state[i];
  }
  return state;
};

const searchFrom = (container: DomContainer, values: unknown[]) => {
  const roots: number[] = [];
  const qrls: FoundQrl[] = [];
  startFromValues(values, roots, qrls);
  return findReachableCode(container, roots, qrls);
};

describe('values the browser made or passed on', () => {
  it('follows a live value that came from a root by that root id: a browser-made handler capturing a restored store lists the computed inside it', async () => {
    const Cart = component$(() => {
      const count = useSignal(1);
      const store = useStore({ total: useComputed$(() => count.value * 2) });
      return <button onClick$={() => console.warn(store.total.value)}>total</button>;
    });
    const { container } = await ssrRenderToDom(<Cart />);
    const store = restoreEvery(container as DomContainer).find(
      (value: any) => value && typeof value === 'object' && 'total' in value
    );

    const code = searchFrom(container as DomContainer, [store]);

    expect(symbolsOf(code).some((s) => s.includes('useComputed'))).toBe(true);
  });

  it("follows an inline value by the root it was written in: a handler capturing a context value { total } lists total's function", async () => {
    const Ctx = createContextId<{ total: { value: number } }>('total-ctx');
    const App = component$(() => {
      const count = useSignal(1);
      const total = useComputed$(() => count.value * 2);
      useContextProvider(Ctx, { total });
      return <button onClick$={() => count.value++}>+</button>;
    });
    const { container } = await ssrRenderToDom(<App />);
    const state = restoreEvery(container as DomContainer);
    const contextValue = findInline(state, (value) => 'total' in value);

    const code = searchFrom(container as DomContainer, [contextValue]);

    expect(contextValue).toBeTruthy();
    expect(symbolsOf(code).some((s) => s.includes('total_useComputed'))).toBe(true);
  });

  it("lists a QRL or computed given directly: a handler capturing a computed its render made lists that computed's function", async () => {
    const { container } = await ssrRenderToDom(<p>page</p>);
    const doubled = createComputed$(() => 2);

    const code = searchFrom(container as DomContainer, [{ doubled }, doubled]);

    expect(code.$logic$).toHaveLength(1);
    expect(code.$logic$[0].$symbol$).toContain('createComputed');
  });

  it('never looks inside a value the browser made: a handler capturing a browser-made array reads none of its items or keys', async () => {
    const { container } = await ssrRenderToDom(<p>page</p>);
    const reads: PropertyKey[] = [];
    const rows = new Proxy([{ id: 1 }, { id: 2 }], {
      get(target, key, receiver) {
        if (typeof key === 'string') {
          reads.push(key);
        }
        return Reflect.get(target, key, receiver);
      },
      ownKeys(target) {
        reads.push('ownKeys');
        return Reflect.ownKeys(target);
      },
    });

    searchFrom(container as DomContainer, [rows]);

    expect(reads).toEqual([]);
  });
});

const findInline = (roots: unknown[], isIt: (value: Record<string, unknown>) => boolean) => {
  const seen = new Set<unknown>();
  const stack = roots.slice();
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) {
      continue;
    }
    seen.add(value);
    if (!Array.isArray(value) && isIt(value as Record<string, unknown>) && !roots.includes(value)) {
      return value;
    }
    stack.push(...(Array.isArray(value) ? value : Object.values(value)));
  }
  return undefined;
};
