import { component$, createContextId, Slot } from '@qwik.dev/core';
import { useContext, useContextProvider, useSignal, useStore } from '@qwik.dev/core';
import { describe, expect, it } from 'vitest';
import { testRenderer } from '../test-utils';

const debug = false;

const { name, render } = testRenderer;

describe(`${name}: slot`, () => {
  it('projects default and named slots', async () => {
    const Card = component$(() => {
      return (
        <section>
          <header>
            <Slot name="header" />
          </header>
          <main>
            <Slot />
          </main>
        </section>
      );
    });

    const App = component$(() => {
      return (
        <Card>
          <h1 q:slot="header">Title</h1>
          <p>Body</p>
        </Card>
      );
    });

    const { container, cleanup } = await render(App, { debug });

    expect(container.querySelector('header')?.textContent).toBe('Title');
    expect(container.querySelector('main')?.textContent).toBe('Body');
    cleanup();
  });

  it('renders slot fallback when no projection exists', async () => {
    const Empty = component$(() => {
      return (
        <section>
          <Slot>
            <span>Fallback</span>
          </Slot>
        </section>
      );
    });

    const { container, cleanup } = await render(Empty, { debug });

    expect(container.querySelector('section')?.textContent).toBe('Fallback');
    cleanup();
  });

  it('renders slot after a dynamic SSR attr', async () => {
    const Button = component$((props: { id: string }) => {
      return (
        <button id={props.id}>
          <Slot />
        </button>
      );
    });

    const App = component$(() => {
      return <Button id="run">Run</Button>;
    });

    const { container, cleanup } = await render(App, { debug });

    expect(container.querySelector('#run')?.textContent).toBe('Run');
    cleanup();
  });

  it('provides parent context to projected slot children', async () => {
    const contextId = createContextId<string>('slot-parent-context');

    const Parent = component$(() => {
      useContextProvider(contextId, 'provided');
      return (
        <section>
          <Slot />
        </section>
      );
    });

    const Child = component$(() => {
      const value = useContext(contextId);
      return <span>{value}</span>;
    });

    const App = component$(() => {
      return (
        <Parent>
          <Child />
        </Parent>
      );
    });

    const { container, cleanup } = await render(App, { debug });

    expect(container.querySelector('span')?.textContent).toBe('provided');
    cleanup();
  });

  it('provides parent context to a slot projected inside a branch', async () => {
    const contextId = createContextId<string>('slot-branch-context');

    const Projector = component$(() => {
      const shown = useSignal(false);
      return !shown.value ? <button onClick$={() => (shown.value = true)}>show</button> : <Slot />;
    });

    const Child = component$(() => {
      const value = useContext(contextId);
      return <span id="projected">{value}</span>;
    });

    const App = component$(() => {
      useContextProvider(contextId, 'provided');
      return (
        <Projector>
          <Child />
        </Projector>
      );
    });

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    expect(container.querySelector('#projected')).toBeFalsy();

    await qwikLoader?.dispatch(container.querySelector('button')!, 'click');

    expect(container.querySelector('#projected')?.textContent).toBe('provided');
    cleanup();
  });

  it('provides parent context to every sibling projected inside a branch', async () => {
    const contextId = createContextId<string>('slot-branch-siblings-context');

    const Projector = component$(() => {
      const shown = useSignal(false);
      return !shown.value ? <button onClick$={() => (shown.value = true)}>show</button> : <Slot />;
    });

    const First = component$(() => {
      const value = useContext(contextId);
      return <span id="first">{value}</span>;
    });

    const Second = component$(() => {
      const value = useContext(contextId);
      return <span id="second">{value}</span>;
    });

    const App = component$(() => {
      useContextProvider(contextId, 'provided');
      return (
        <Projector>
          <First />
          <Second />
        </Projector>
      );
    });

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    await qwikLoader?.dispatch(container.querySelector('button')!, 'click');

    // The second sibling is projected after the first one resolves, on a separate code path.
    expect(container.querySelector('#first')?.textContent).toBe('provided');
    expect(container.querySelector('#second')?.textContent).toBe('provided');
    cleanup();
  });

  it('provides app context to projected slot children', async () => {
    const contextId = createContextId<string>('slot-app-context');

    const Parent = component$(() => {
      return (
        <section>
          <Slot />
        </section>
      );
    });

    const Child = component$(() => {
      const value = useContext(contextId);
      return <span>{value}</span>;
    });

    const App = component$(() => {
      useContextProvider(contextId, 'provided');
      return (
        <Parent>
          <Child />
        </Parent>
      );
    });

    const { container, cleanup } = await render(App, { debug });

    expect(container.querySelector('span')?.textContent).toBe('provided');
    cleanup();
  });

  it('toggles a projected slot after render', async () => {
    const Toggle = component$(() => {
      const shown = useSignal(true);
      return (
        <section>
          <button onClick$={() => (shown.value = !shown.value)}>toggle</button>
          {shown.value && <Slot />}
        </section>
      );
    });

    const App = component$(() => {
      return (
        <Toggle>
          <span id="projected">Projected</span>
        </Toggle>
      );
    });

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    const button = container.querySelector('button')!;

    expect(container.querySelector('#projected')?.textContent).toBe('Projected');

    await qwikLoader?.dispatch(button, 'click');
    expect(container.querySelector('#projected')).toBeFalsy();

    await qwikLoader?.dispatch(button, 'click');
    expect(container.querySelector('#projected')?.textContent).toBe('Projected');
    cleanup();
  });

  it('a projection hidden and shown again without any Catch keeps its state', async () => {
    const Toggle = component$(() => {
      const shown = useSignal(true);
      return (
        <section>
          <button id="toggle" onClick$={() => (shown.value = !shown.value)}>
            toggle
          </button>
          {shown.value && <Slot />}
        </section>
      );
    });

    const Counter = component$(() => {
      const count = useSignal(0);
      return (
        <button id="count" onClick$={() => count.value++}>
          {count.value}
        </button>
      );
    });

    const App = component$(() => {
      return (
        <Toggle>
          <Counter />
        </Toggle>
      );
    });

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    const click = (selector: string) =>
      qwikLoader?.dispatch(container.querySelector(selector)!, 'click');

    await click('#count');
    await click('#count');
    expect(container.querySelector('#count')?.textContent).toBe('2');

    await click('#toggle');
    expect(container.querySelector('#count')).toBeFalsy();

    await click('#toggle');
    expect(container.querySelector('#count')?.textContent).toBe('2');
    cleanup();
  });

  it('updates conditional content inside a projection', async () => {
    const Frame = component$(() => {
      return (
        <section>
          <Slot />
        </section>
      );
    });

    const App = component$(() => {
      const shown = useSignal(true);
      return (
        <Frame>
          <button onClick$={() => (shown.value = !shown.value)}>toggle</button>
          {shown.value && <span id="on">On</span>}
        </Frame>
      );
    });

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    const button = container.querySelector('button')!;

    expect(container.querySelector('#on')?.textContent).toBe('On');

    await qwikLoader?.dispatch(button, 'click');

    expect(container.querySelector('#on')).toBeFalsy();
    cleanup();
  });
  // A consumer that re-renders must not dispose the content it is re-projecting.
  it('keeps projected content live across repeated consumer renders', async () => {
    const Switch = component$((props: { pick: string }) => {
      return <Slot name={props.pick} />;
    });

    const Panel = component$(({ count }: { count: number }) => {
      const store = useStore({ flip: false });
      return (
        <div id="panel">
          <button id="flip" onClick$={() => (store.flip = !store.flip)}>
            flip
          </button>
          <Switch pick={store.flip ? 'b' : 'a'}>
            <span q:slot="a">A {count}</span>
            <span q:slot="b">B {count}</span>
          </Switch>
        </div>
      );
    });

    const App = component$(() => {
      const state = useStore({ count: 0 });
      return (
        <div>
          <button id="inc" onClick$={() => state.count++}>
            inc
          </button>
          <Panel count={state.count} />
        </div>
      );
    });

    const { container, cleanup, qwikLoader } = await render(App, { debug });
    const shown = () => container.querySelector('#panel')?.textContent?.replace('flip', '').trim();
    const flip = () => qwikLoader?.dispatch(container.querySelector('#flip')!, 'click');
    const inc = () => qwikLoader?.dispatch(container.querySelector('#inc')!, 'click');

    expect(shown()).toBe('A 0');

    await inc();
    expect(shown()).toBe('A 1');

    await flip();
    expect(shown()).toBe('B 1');

    await flip();
    expect(shown()).toBe('A 1');

    await inc();
    expect(shown()).toBe('A 2');

    cleanup();
  });

  describe('projected content belongs to the component that declares it', () => {
    it('disposes a hidden projection declared inside a removed row', async () => {
      const Consumer = component$(() => {
        const shown = useSignal(true);
        return (
          <>
            <button id="hide-row" onClick$={() => (shown.value = false)} />
            {shown.value && <Slot />}
          </>
        );
      });
      const Parent = component$(() => {
        const rows = useSignal([1]);
        const count = useSignal(0);
        return (
          <>
            <button id="remove-row" onClick$={() => (rows.value = [])} />
            <button id="update-row" onClick$={() => count.value++} />
            {rows.value.map(() => (
              <Consumer>
                <span id="owned-row">{count.value}</span>
              </Consumer>
            ))}
          </>
        );
      });
      const { container, cleanup, qwikLoader } = await render(Parent, { debug });
      const span = container.querySelector('#owned-row')!;
      const click = (id: string) => qwikLoader?.dispatch(container.querySelector(id)!, 'click');
      await click('#hide-row');
      await click('#update-row');
      expect(span.textContent).toBe('1');
      await click('#remove-row');
      await click('#update-row');
      expect(span.textContent).toBe('1');
      expect(span.parentNode).toBeNull();
      cleanup();
    });

    it('keeps an outside projection when its consumer row is removed', async () => {
      const Consumer = component$(() => {
        const rows = useSignal([1]);
        return (
          <>
            <button
              id="rows"
              onClick$={() => {
                rows.value = rows.value.length ? [] : [2];
              }}
            />
            <div id="rows-content">
              {rows.value.map(() => (
                <Slot />
              ))}
            </div>
          </>
        );
      });
      const Parent = component$(() => {
        const count = useSignal(0);
        return (
          <>
            <button id="row-count" onClick$={() => count.value++} />
            <Consumer>
              <span id="row-projected">{count.value}</span>
            </Consumer>
          </>
        );
      });
      const { container, cleanup, qwikLoader } = await render(Parent, { debug });
      const span = container.querySelector('#row-projected');
      const click = (id: string) => qwikLoader?.dispatch(container.querySelector(id)!, 'click');
      await click('#rows');
      expect(container.querySelector('#row-projected')).toBeFalsy();
      await click('#row-count');
      expect(span?.textContent).toBe('1');
      await click('#rows');
      expect(container.querySelector('#row-projected') === span).toBe(true);
      cleanup();
    });

    it('stays live when the consumer re-renders to the same slot name', async () => {
      const CmpA = component$((props: { pick: string; tick: number }) => {
        return <Slot name={props.tick > 100 ? props.pick : props.pick} />;
      });
      const Parent = component$(() => {
        const state = useStore({ count: 0, tick: 0 });
        return (
          <div id="parent">
            <button id="inc" onClick$={() => state.count++}></button>
            <button id="tick" onClick$={() => state.tick++}></button>
            <CmpA pick="a" tick={state.tick}>
              <span q:slot="a">P {state.count}</span>
            </CmpA>
          </div>
        );
      });

      const { container, cleanup, qwikLoader } = await render(Parent, { debug });
      const shown = () => container.querySelector('#parent')?.textContent?.trim();
      const click = (id: string) => qwikLoader?.dispatch(container.querySelector(id)!, 'click');

      await click('#tick');
      await click('#inc');
      expect(shown()).toBe('P 1');
      const span = container.querySelector('#parent span');

      await click('#tick');
      await click('#inc');
      expect(shown()).toBe('P 2');
      expect(container.querySelector('#parent span')).toBe(span);

      cleanup();
    });

    it('stays in memory and current while the consumer does not show it', async () => {
      const CmpA = component$((props: { open: boolean }) => {
        return <div id="consumer">{props.open && <Slot />}</div>;
      });
      const Parent = component$(() => {
        const state = useStore({ open: true, count: 0 });
        return (
          <div>
            <button id="toggle" onClick$={() => (state.open = !state.open)}></button>
            <button id="inc" onClick$={() => state.count++}></button>
            <CmpA open={state.open}>
              <span>P {state.count}</span>
            </CmpA>
          </div>
        );
      });

      const { container, cleanup, qwikLoader } = await render(Parent, { debug });
      const shown = () => container.querySelector('#consumer')?.textContent?.trim();
      const click = (id: string) => qwikLoader?.dispatch(container.querySelector(id)!, 'click');
      expect(shown()).toBe('P 0');
      const ssrSpan = container.querySelector('#consumer span');

      await click('#toggle');
      expect(shown()).toBe('');
      await click('#toggle');
      expect(shown()).toBe('P 0');
      const span = container.querySelector('#consumer span');
      expect(span === ssrSpan).toBe(true);

      await click('#toggle');
      await click('#inc');
      expect(shown()).toBe('');
      expect(span?.textContent).toBe('P 1');
      await click('#toggle');
      expect(shown()).toBe('P 1');
      // the same content comes back: it was kept, not rendered again
      expect(container.querySelector('#consumer span')).toBe(span);

      cleanup();
    });
  });
});
