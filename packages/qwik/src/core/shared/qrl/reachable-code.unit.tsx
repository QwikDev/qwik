import { $, component$, useComputed$, useSignal, useStore, useTask$ } from '@qwik.dev/core';
import { ssrRenderToDom } from '@qwik.dev/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DomContainer } from '../../client/dom-container';
import type { PreloaderGlobal } from '../../preloader/bridge';
import { getPageState } from '../serdes/page-state';
import { captureRootIds, findReachableCode } from './reachable-code';

/** The roots a click on `button` starts from: the handler's captures and its element's items. */
const clickRoots = (button: Element): number[] => {
  const handler = button.getAttribute('q-e:click')!;
  const roots = captureRootIds(handler.slice(handler.lastIndexOf('#') + 1));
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

const symbolsOf = (code: { logic: { $symbol$: string }[] }) => code.logic.map((q) => q.$symbol$);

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

      expect(code.renderChunks.length).toBeGreaterThan(0);
      expect(symbolsOf(code).some((s) => s.includes('Panel_component'))).toBe(false);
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

      expect(code.logicChunks).toContain('save.js');
      expect(code.logicChunks).not.toContain('child-click.js');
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

      expect(code.renderChunks).toEqual([]);
      expect(symbolsOf(code).some((s) => s.includes('Panel_component'))).toBe(true);
    });

    it("lists only a QRL's own chunk before the bundle graph loads: a handler capturing total lists total's chunk alone", async () => {
      const { code } = await searchClick(<App />);

      expect(code.logicChunks).toEqual([]);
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
      const cursor = getPageState(container)!.cursor;
      const open = vi.spyOn(cursor, '$open$');

      const again = findReachableCode(container as DomContainer, roots);

      expect(open).not.toHaveBeenCalled();
      expect(again).toEqual(code);
    });
  });
});
