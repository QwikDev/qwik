import { domRender, ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Fragment,
  Fragment as Component,
  Fragment as Signal,
  Fragment as Projection,
  Slot,
  component$,
  useSignal,
  useTask$,
} from '@qwik.dev/core';
import { ErrorProvider } from '../../testing/rendering.unit-util';

const debug = false; //true;
Error.stackTraceLimit = 100;

const listenForDevErrors = (document: Document) => {
  const devErrors: unknown[] = [];
  vi.stubGlobal('CustomEvent', document.createEvent('CustomEvent').constructor);
  document.addEventListener('qdeverror', (event) =>
    devErrors.push((event as CustomEvent<{ error: unknown }>).detail.error)
  );
  return devErrors;
};

const messagesOf = (errors: unknown[]) => errors.map((error) => (error as Error).message);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: ErrorProvider capture', ({ render }) => {
  it('reports a render error without moving the component: a component that throws on its second render keeps its <main>, and one qdeverror carries the error', async () => {
    const Cmp = component$(() => {
      const counter = useSignal(0);
      if (counter.value !== 0) {
        throw new Error('error');
      }
      return (
        <main>
          {''}
          <button onClick$={() => counter.value++}>{counter.value}</button>
        </main>
      );
    });

    const { vNode, document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );
    const devErrors = listenForDevErrors(document);

    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Projection ssr-required>
          <Component ssr-required>
            <main>
              {''}
              <button>
                <Signal ssr-required>1</Signal>
              </button>
            </main>
          </Component>
        </Projection>
      </Component>
    );
    expect(messagesOf(devErrors)).toEqual(['error']);
  });

  it("reports a render error without moving a fragment's nodes: the component keeps its text and its button", async () => {
    const Cmp = component$(() => {
      const counter = useSignal(0);
      if (counter.value !== 0) {
        throw new Error('error');
      }
      return (
        <>
          {''}
          <button onClick$={() => counter.value++}>{counter.value}</button>
        </>
      );
    });

    const { vNode, document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Projection ssr-required>
          <Component ssr-required>
            <Fragment ssr-required>
              {''}
              <button>
                <Signal ssr-required>1</Signal>
              </button>
            </Fragment>
          </Component>
        </Projection>
      </Component>
    );
  });

  it('inserts a node before a component that failed to render: #inserted lands before its <main>', async () => {
    const ErrorCmp = component$(() => {
      const counter = useSignal(0);
      if (counter.value !== 0) {
        throw new Error('error');
      }
      return (
        <main>
          <button id="error-btn" onClick$={() => counter.value++}>
            {counter.value}
          </button>
        </main>
      );
    });

    const Parent = component$(() => {
      const show = useSignal(false);
      return (
        <>
          <button id="show-btn" onClick$={() => (show.value = true)}>
            toggle
          </button>
          {show.value && <div id="inserted">inserted</div>}
          <ErrorCmp />
        </>
      );
    });

    const { vNode, document } = await render(
      <ErrorProvider>
        <Parent />
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, '#error-btn', 'click');
    await trigger(document.body, '#show-btn', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Projection ssr-required>
          <Component ssr-required>
            <Fragment ssr-required>
              <button id="show-btn">toggle</button>
              <div id="inserted">inserted</div>
              <Component ssr-required>
                <main>
                  <button id="error-btn">
                    <Signal ssr-required>1</Signal>
                  </button>
                </main>
              </Component>
            </Fragment>
          </Component>
        </Projection>
      </Component>
    );
  });

  it('reports a handler error without moving its element: the button stays before the div, and one qdeverror carries the error', async () => {
    const Cmp = component$(() => {
      const counter = useSignal(0);
      return (
        <>
          <button
            onClick$={() => {
              counter.value++;
              throw new Error('error');
            }}
          >
            error
          </button>
          <div>some div</div>
        </>
      );
    });

    const { vNode, document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );
    const devErrors = listenForDevErrors(document);

    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Projection ssr-required>
          <Component ssr-required>
            <Fragment ssr-required>
              <button>error</button>
              <div>some div</div>
            </Fragment>
          </Component>
        </Projection>
      </Component>
    );
    expect(messagesOf(devErrors)).toEqual(['error']);
  });

  it('finishes the render when a handler changes state and then throws: the click shows the button with the new count', async () => {
    const Cmp = component$(() => {
      const counter = useSignal(0);
      const label = counter.value === 0 ? 'zero' : 'one';
      return (
        <>
          <button
            onClick$={() => {
              counter.value++;
              throw new Error('error');
            }}
          >
            {label}
          </button>
          <div>some div</div>
        </>
      );
    });

    const { vNode, document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Projection ssr-required>
          <Component ssr-required>
            <Fragment ssr-required>
              <button>one</button>
              <div>some div</div>
            </Fragment>
          </Component>
        </Projection>
      </Component>
    );
  });

  it("leaves the page's other updates alone: the child component next to that button shows 'child one'", async () => {
    const Child = component$((props: { label: string }) => {
      const text = props.label === 'zero' ? 'child zero' : 'child one';
      return <span>{text}</span>;
    });
    const Cmp = component$(() => {
      const counter = useSignal(0);
      const label = counter.value === 0 ? 'zero' : 'one';
      return (
        <>
          <button
            onClick$={() => {
              counter.value++;
              throw new Error('error');
            }}
          >
            {label}
          </button>
          <Child label={label} />
        </>
      );
    });

    const { document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, 'button', 'click');

    expect(document.querySelector('button')!.textContent).toBe('one');
    expect(document.querySelector('span')!.textContent).toBe('child one');
  });

  it("keeps an element in place when its component renders again after its handler threw: #throws shows 'count 1' after #more is clicked", async () => {
    const Cmp = component$(() => {
      const counter = useSignal(0);
      const label = 'count ' + counter.value;
      return (
        <>
          <button
            id="throws"
            onClick$={() => {
              throw new Error('error at ' + counter.value);
            }}
          >
            {label}
          </button>
          <button id="more" onClick$={() => counter.value++}>
            more
          </button>
        </>
      );
    });

    const { document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, '#throws', 'click');
    await trigger(document.body, '#more', 'click');

    const buttons = Array.from(document.querySelectorAll('button'));
    expect(buttons.map((button) => [button.id, button.textContent])).toEqual([
      ['throws', 'count 1'],
      ['more', 'more'],
    ]);
  });

  it('reports an error it cannot annotate: a handler that throws a frozen Error gives one qdeverror', async () => {
    const Cmp = component$(() => {
      const clicks = useSignal(0);
      return (
        <button
          onClick$={() => {
            clicks.value++;
            throw Object.freeze(new Error('frozen ' + clicks.value));
          }}
        >
          throws
        </button>
      );
    });

    const { document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );
    const devErrors = listenForDevErrors(document);

    await trigger(document.body, 'button', 'click');

    expect(messagesOf(devErrors)).toEqual(['frozen 1']);
  });

  it('reports each error from the same element: two clicks give two qdeverror events, and the button stays where it was', async () => {
    const Cmp = component$(() => {
      const clicks = useSignal(0);
      return (
        <section>
          <button
            onClick$={() => {
              clicks.value++;
              throw new Error('click ' + clicks.value);
            }}
          >
            throws
          </button>
        </section>
      );
    });

    const { document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );
    const devErrors = listenForDevErrors(document);

    await trigger(document.body, 'button', 'click');
    await trigger(document.body, 'button', 'click');

    expect(messagesOf(devErrors)).toEqual(['click 1', 'click 2']);
    expect(document.querySelector('button')!.parentElement!.tagName).toBe('SECTION');
  });

  it('leaves child components and slots in place after a render error and a good render: the child component and the projected text show', async () => {
    const Child = component$(() => <b id="child">child</b>);
    const Cmp = component$(() => {
      const counter = useSignal(0);
      if (counter.value === 1) {
        throw new Error('error');
      }
      return (
        <>
          <button onClick$={() => counter.value++}>{counter.value}</button>
          <Child />
          <Slot />
        </>
      );
    });

    const { document } = await render(
      <ErrorProvider>
        <Cmp>
          <i id="projected">projected</i>
        </Cmp>
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, 'button', 'click');
    await trigger(document.body, 'button', 'click');

    expect(document.querySelector('button')!.textContent).toBe('2');
    expect(document.querySelector('#child')?.textContent).toBe('child');
    expect(document.querySelector('#projected')?.textContent).toBe('projected');
  });

  it('leaves signal text in place after a task error: the count updates inside the component', async () => {
    const Cmp = component$(() => {
      const counter = useSignal(0);
      useTask$(({ track }) => {
        if (track(counter) === 1) {
          throw new Error('task error');
        }
      });
      return (
        <>
          <button onClick$={() => counter.value++}>inc</button>
          {counter.value}
        </>
      );
    });

    const { vNode, document } = await render(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );

    await trigger(document.body, 'button', 'click');
    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Projection ssr-required>
          <Component ssr-required>
            <Fragment ssr-required>
              <button>inc</button>
              <Signal ssr-required>2</Signal>
            </Fragment>
          </Component>
        </Projection>
      </Component>
    );
  });
});
