import {
  component$,
  createComputed$,
  useComputed$,
  useConstant,
  useSignal,
  useStore,
  type ReadonlySignal,
} from '@qwik.dev/core';
import { ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { holdCodeOf } from './held-code';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { delay } from '../shared/utils/promises';

const log = () => (globalThis as any).log as unknown[];

let heldCode: ReturnType<typeof holdCodeOf> | null = null;

/** Holds the code of the symbols holding `name` for `ms`. */
const slowCode = (name: string, ms = 20) => {
  heldCode = holdCodeOf((symbol) => symbol.includes(name));
  setTimeout(heldCode.release, ms);
};

const failingCode = (name: string) => {
  heldCode = holdCodeOf(
    (symbol) => symbol.includes(name),
    new TypeError('Failed to fetch dynamically imported module: /q-c.js')
  );
};

let qErrors: unknown[] = [];
let consoleError: ReturnType<typeof vi.spyOn>;

const listenForQErrors = (document: Document) => {
  document.addEventListener('qerror', (event) => qErrors.push((event as CustomEvent).detail));
  vi.stubGlobal('CustomEvent', document.createEvent('CustomEvent').constructor);
};

beforeEach(() => {
  (globalThis as any).log = [];
  qErrors = [];
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  heldCode?.restore();
  heldCode = null;
  consoleError.mockRestore();
  vi.unstubAllGlobals();
});

describe('server-written state', () => {
  describe('the wait before a handler', () => {
    it("waits for a computed the event's props restore: props.store.deep.total.value logs once", async () => {
      const Child = component$((props: { store: { deep: { total: ReadonlySignal<number> } } }) => (
        <button onClick$={() => log().push(props.store.deep.total.value)}>read</button>
      ));
      const App = component$(() => {
        const count = useSignal(3);
        const total = useComputed$(() => count.value * 2);
        const store = useStore({ deep: { total } });
        return <Child store={store} />;
      });
      const { document } = await ssrRenderToDom(<App />);
      slowCode('useComputed');

      await trigger(document.body, 'button', 'click');

      expect(log()).toEqual([6]);
    });

    it("waits for a computed the event's list item restores: a handler on row 2 reading row.total.value logs once", async () => {
      const List = component$(() => {
        const rows = useConstant(() =>
          [1, 2, 3].map((n) => ({ n, total: createComputed$(() => n * 10) }))
        );
        return (
          <ul>
            {rows.map((row) => (
              <li key={row.n}>
                <button id={'row' + row.n} onClick$={() => log().push(row.total.value)}>
                  {row.n}
                </button>
              </li>
            ))}
          </ul>
        );
      });
      const { document } = await ssrRenderToDom(<List />);
      slowCode('createComputed');

      await trigger(document.body, '#row2', 'click');

      expect(log()).toEqual([20]);
    });

    it('runs each of two events once, in order: two quick clicks log 1 then 2', async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              count.value++;
              log().push(`${count.value}:${double.value}`);
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      slowCode('useComputed');

      const first = trigger(document.body, 'button', 'click');
      const second = trigger(document.body, 'button', 'click');
      await Promise.all([first, second]);

      expect(log()).toEqual(['1:2', '2:4']);
    });

    it("runs in the click's own task when its logic is loaded: a second click logs before any await", async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        const double = useComputed$(() => count.value * 2);
        return <button onClick$={() => log().push(double.value)}>+</button>;
      });
      const { document } = await ssrRenderToDom(<Counter />);
      slowCode('useComputed');
      await trigger(document.body, 'button', 'click');

      const second = trigger(document.body, 'button', 'click');
      log().push('dispatched');
      await second;

      expect(log()).toEqual([0, 0, 'dispatched']);
    });
  });

  describe('failed loads', () => {
    it('reports a failed chunk the handler reads once: 1 qerror and 1 logged error', async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const double = useComputed$(() => count.value * 2);
        return (
          <button
            onClick$={() => {
              count.value++;
              log().push(double.value);
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      failingCode('useComputed');

      await trigger(document.body, 'button', 'click');
      await delay(10);

      expect(log()).toEqual([]);
      expect(qErrors).toHaveLength(1);
      expect(consoleError).toHaveBeenCalledTimes(1);
    });

    it("runs the handler when logic it doesn't read fails to load: the handler logs, no qerror", async () => {
      const Counter = component$(() => {
        const count = useSignal(1);
        const unused = useComputed$(() => count.value * 2);
        const store = useStore({ unused });
        return (
          <button
            onClick$={() => {
              log().push('ran');
              if (log().length > 5) {
                log().push(store.unused.value);
              }
            }}
          >
            +
          </button>
        );
      });
      const { document } = await ssrRenderToDom(<Counter />);
      listenForQErrors(document);
      failingCode('useComputed');

      await trigger(document.body, 'button', 'click');
      await delay(10);

      expect(log()).toEqual(['ran']);
      expect(qErrors).toEqual([]);
    });
  });
});
