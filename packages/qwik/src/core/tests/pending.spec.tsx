import { component$, Pending, useComputed$, useSignal, type ComputedSignal } from '@qwik.dev/core';
import { describe, expect, it, vi } from 'vitest';
import { delay } from '../shared/utils/promises';
import { ssrRender, testRenderer } from '../test-utils';

const debug = false;

const { name, render } = testRenderer;

describe(`${name}: pending`, () => {
  it('keeps sibling bindings in place after Pending renders ready content', async () => {
    const App = component$(() => {
      const label = useSignal('label');
      const count = useSignal(0);
      return (
        <main>
          <Pending fallback$={(() => <p id="loading">loading</p>) as any}>
            <p id="value">ready</p>
          </Pending>
          <b id="label">{label.value}</b>
          <i id="count">{count.value}</i>
          {/* trailing nodes keep the bindings above on start-relative paths */}
          <hr />
          <hr />
          <hr />
          <hr />
        </main>
      );
    });

    const { container, cleanup } = await render(App, { debug });
    try {
      expect(container.querySelector('#label')!.textContent).toBe('label');
      expect(container.querySelector('#count')!.textContent).toBe('0');
    } finally {
      cleanup();
    }
  });

  it('updates the parent while scalar content under Pending waits', async () => {
    const App = component$(() => {
      const version = useSignal(0);
      const count = useSignal(0);
      const value = useComputed$(() => {
        if (version.value === 0) {
          return 'ready';
        }
        return new Promise<string>((resolve) => {
          (globalThis as any).__resolvePendingScalar = resolve;
        });
      });
      return (
        <section>
          <button
            id="refresh"
            onClick$={() => {
              version.value++;
              value.clear();
            }}
          >
            refresh
          </button>
          <button id="increment" onClick$={() => count.value++}>
            increment
          </button>
          <p id="count">{count.value}</p>
          <Pending fallback$={(() => <p id="loading">loading</p>) as any}>
            <p id="value">{value.value}</p>
          </Pending>
        </section>
      );
    });
    const { container, cleanup, qwikLoader } = await render(App, { debug });
    try {
      await vi.waitFor(() => expect(container.querySelector('#value')?.textContent).toBe('ready'));
      await qwikLoader?.dispatch(container.querySelector('#refresh')!, 'click');
      await vi.waitFor(() => expect(container.querySelector('#loading')).toBeTruthy());
      await qwikLoader?.dispatch(container.querySelector('#increment')!, 'click');
      expect(container.querySelector('#count')?.textContent).toBe('1');
      expect(container.querySelector('#loading')).toBeTruthy();
      (globalThis as any).__resolvePendingScalar('updated');
      await vi.waitFor(() =>
        expect(container.querySelector('#value')?.textContent).toBe('updated')
      );
      expect(container.querySelector('#loading')).toBeFalsy();
    } finally {
      (globalThis as any).__resolvePendingScalar?.('updated');
      delete (globalThis as any).__resolvePendingScalar;
      cleanup();
    }
  });

  it('renders a late segment that reads a root-owned async computed still loading', async () => {
    const Reader = component$((props: { value: ComputedSignal<string> }) => (
      <span id="late-async-computed">{props.value.value}</span>
    ));
    const App = component$(() => {
      const loaded = useComputed$(async ({ abortSignal }) => {
        await delay(10);
        return abortSignal.aborted ? 'aborted' : 'loaded';
      });
      return (
        <main>
          <Pending fallback$={(() => <p>Waiting async computed</p>) as any}>
            <Reader value={loaded as ComputedSignal<string>} />
          </Pending>
        </main>
      );
    });

    const { container, cleanup } = await render(App, { debug });
    try {
      await vi.waitFor(() =>
        expect(container.querySelector('#late-async-computed')?.textContent).toBe('loaded')
      );
    } finally {
      cleanup();
    }
  });
});

describe.runIf(testRenderer.render === ssrRender)('ssrRender: out-of-order pending', () => {
  it('renders a static column width without writing it to late segment state', async () => {
    const Table = component$(() => {
      const columns = [{ width: '37ch', render: () => 'Name' }];
      return (
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th style={column.width ? { width: column.width } : undefined}>
                  {column.render()}
                </th>
              ))}
            </tr>
          </thead>
        </table>
      );
    });
    const App = component$(() => (
      <Pending fallback$={(() => <p>Loading</p>) as any}>
        {delay(10).then(() => <Table />) as any}
      </Pending>
    ));

    const { document, cleanup } = await ssrRender(App, { debug });
    try {
      await vi.waitFor(() => expect(document.querySelector('th')).toBeTruthy());
      expect(document.querySelector('th')!.getAttribute('style')).toContain('37ch');
      const lateStates = document.querySelectorAll('script[type="qwik/state"][q\\:s]');
      expect(lateStates.length).toBeGreaterThan(0);
      for (let i = 0; i < lateStates.length; i++) {
        expect(lateStates[i].textContent ?? '').not.toContain('37ch');
      }
    } finally {
      cleanup();
    }
  });

  it('keeps a root-owned async computed running for a late segment when another segment fails', async () => {
    const Reader = component$((props: { value: ComputedSignal<string> }) => (
      <span>{props.value.value}</span>
    ));
    const App = component$(() => {
      const loaded = useComputed$(async ({ abortSignal }) => {
        await delay(30);
        (globalThis as any).__computedWasAborted = abortSignal.aborted;
        return 'loaded';
      });
      return (
        <main>
          <Pending>
            {delay(5).then(() => Promise.reject(new Error('segment failed'))) as any}
          </Pending>
          <Pending>
            <Reader value={loaded as ComputedSignal<string>} />
          </Pending>
        </main>
      );
    });

    try {
      await expect(ssrRender(App, { debug })).rejects.toThrow('segment failed');
      expect((globalThis as any).__computedWasAborted).toBe(false);
    } finally {
      delete (globalThis as any).__computedWasAborted;
    }
  });
});
