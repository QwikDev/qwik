import { component$, useSignal, useVisibleTask$ } from '@qwik.dev/core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testRenderer, type RenderResult } from '../test-utils';
import { triggerAll } from './test-hooks';

const { name, render } = testRenderer;

const inFlight: Promise<unknown>[] = [];

const renderApp: typeof render = async (App) => {
  const result = await render(App);
  onTestFinished(result.cleanup);
  return result;
};

function dispatch(result: RenderResult, selector: string, type: string): Promise<unknown> {
  return result.qwikLoader!.dispatch(result.document.querySelector(selector)!, type);
}

/** Dispatches without waiting, so the test can look at the DOM while a render waits. */
function startClick(result: RenderResult, selector: string): void {
  inFlight.push(dispatch(result, selector, 'click'));
}

async function settle(result: RenderResult): Promise<void> {
  await Promise.all(inFlight.splice(0));
  await result.flush();
}

function createGate() {
  let release!: () => void;
  let enter!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  const entered = new Promise<void>((resolve) => (enter = resolve));
  const state = { wait, enter, afterFlush: [] as string[] };
  (globalThis as any).__independentRenderCommit = state;
  return { state, entered, release };
}

const SlowToast = component$<{ count: number }>(({ count }) => {
  const state = (globalThis as any).__independentRenderCommit;
  if (count === 0) {
    return <span id="toast">old toast</span>;
  }
  state.enter();
  return state.wait.then(() => <span id="toast">toast {count}</span>);
});

describe(`${name}: independent render commits`, () => {
  it('commits all siblings together when none of them waits', async () => {
    const gate = createGate();
    const Row = component$<{ count: number }>((props) => {
      const element = useSignal<Element>();
      useVisibleTask$(() => {
        Number(props.count);
        (globalThis as any).__independentRenderCommit.afterFlush.push(
          element.value?.parentElement?.textContent
        );
      });
      return <span ref={element}>{Number(props.count)}</span>;
    });
    const App = component$(() => {
      const count = useSignal(0);
      const value = count.value;
      return (
        <section>
          <button id="update" onClick$={() => count.value++}>
            update
          </button>
          <p id="rows">
            <Row count={value} />
            <Row count={value} />
            <Row count={value} />
          </p>
        </section>
      );
    });
    const result = await renderApp(App);
    await triggerAll(result.container, '#rows span', 'qvisible');
    gate.state.afterFlush.length = 0;
    await dispatch(result, '#update', 'click');
    expect(gate.state.afterFlush).toEqual(['111', '111', '111']);
  });

  it('keeps the previous page until a replacement subtree finishes', async () => {
    const gate = createGate();
    const Page = component$(() => (
      <section id="new-page">
        <h1>new page</h1>
        <SlowToast count={1} />
      </section>
    ));
    const App = component$(() => {
      const next = useSignal(false);
      return (
        <div>
          <button id="navigate" onClick$={() => (next.value = true)}>
            navigate
          </button>
          {next.value ? <Page /> : <main id="old-page">old page</main>}
        </div>
      );
    });
    const result = await renderApp(App);
    const { document } = result;
    const previous = document.querySelector('#old-page');
    try {
      startClick(result, '#navigate');
      await gate.entered;
      expect(previous?.isConnected).toBe(true);
      expect(document.querySelector('#old-page')).toBe(previous);
      expect(document.querySelector('#new-page')).toBeFalsy();
    } finally {
      gate.release();
      await settle(result);
    }
    expect(document.querySelector('#old-page')).toBeFalsy();
    expect(document.querySelector('#new-page')?.textContent).toBe('new pagetoast 1');
  });

  it('keeps keyed reorders together until their inserted subtree is ready', async () => {
    const gate = createGate();
    const Row = component$<{ name: string }>(({ name }) => (
      <label data-row={name}>
        <input value={name} />
      </label>
    ));
    const App = component$(() => {
      const next = useSignal(false);
      const changed = next.value;
      return (
        <section>
          <button id="reorder" onClick$={() => (next.value = true)}>
            reorder
          </button>
          {changed
            ? [
                <Row key="b" name="b" />,
                <SlowToast key="slow" count={1} />,
                <Row key="a" name="a" />,
              ]
            : [<Row key="a" name="a" />, <Row key="b" name="b" />]}
        </section>
      );
    });
    const result = await renderApp(App);
    const { document } = result;
    const input = document.querySelector('[data-row="a"] input') as HTMLInputElement;
    input.value = 'edited';
    const rows = () =>
      Array.from(document.querySelectorAll('[data-row]')).map((row) =>
        row.getAttribute('data-row')
      );
    try {
      startClick(result, '#reorder');
      await gate.entered;
      expect(rows()).toEqual(['a', 'b']);
      expect(input.isConnected).toBe(true);
    } finally {
      gate.release();
      await settle(result);
    }
    expect(rows()).toEqual(['b', 'a']);
    expect(document.querySelector('[data-row="a"] input')).toBe(input);
    expect(input.value).toBe('edited');
  });
});
