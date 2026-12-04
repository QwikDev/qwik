import {
  $,
  Slot,
  component$,
  createAsyncQrl,
  createContextId,
  createSignal,
  useComputed$,
  useContext,
  useContextProvider,
  useSignal,
  useTask$,
  useVisibleTask$,
  type Signal,
} from '@qwik.dev/core';
import { domRender } from '@qwik.dev/core/testing';
import { expect, it, vi } from 'vitest';
import { ErrorProvider } from '../../testing/rendering.unit-util';
import { delay } from '../shared/utils/promises';
import { hasWaitingHosts } from '../shared/cursor/cursor-props';
import type { AsyncSignalImpl } from '../reactive-primitives/impl/async-signal-impl';

interface List {
  items: string[];
}

// Module bindings keep the scenario out of the components' serialized captures.
const scenario = {
  list: undefined as AsyncSignalImpl<List> | undefined,
  runs: [] as number[],
  trigger: undefined as Signal<number> | undefined,
  events: undefined as string[] | undefined,
  show: undefined as Signal<boolean> | undefined,
  load: undefined as Signal<boolean> | undefined,
  tick: undefined as Signal<number> | undefined,
};

/** An async signal whose first computation never settles until it is aborted. */
function createCancellableList() {
  scenario.list = createAsyncQrl<List>(
    $(
      async ({ abortSignal }) =>
        new Promise<List>((_, reject) => {
          abortSignal.addEventListener('abort', () => reject(abortSignal.reason), { once: true });
        })
    )
  ) as AsyncSignalImpl<List>;
  scenario.runs = [];
  return scenario.list;
}

/** Renders while the first computation is pending, then cancels it. */
async function renderAndCancel(jsx: any) {
  const list = createCancellableList();
  const rendered = domRender(jsx);
  await delay(0);
  list.abort();
  const { document, container } = await rendered;
  return { document, container, list };
}

const ListContext = createContextId<List>('not-ready-list');
const ListHost = component$(() => {
  useContextProvider(ListContext, scenario.list!.value);
  return (
    <section>
      <Slot />
    </section>
  );
});
const ListCount = component$(() => {
  const list = useContext(ListContext);
  return <p id="count">{list.items.length}</p>;
});

it('skips a render that reads a cancelled value and reruns when it arrives', async () => {
  const Child = component$(() => {
    const list = scenario.list!.value;
    return <p id="count">{list.items.length}</p>;
  });
  const { document, container, list } = await renderAndCancel(<Child />);
  const onError = vi.spyOn(container, 'handleError');
  expect(document.querySelector('#count')).toBeFalsy();

  list.value = { items: ['a', 'b'] };
  await container.$renderPromise$;
  expect(document.querySelector('#count')?.textContent).toBe('2');
  expect(onError).not.toHaveBeenCalled();
});

it('holds projected content until its host renders: a host that provides a cancelled value as context renders its slotted reader once the value arrives', async () => {
  const { document, container, list } = await renderAndCancel(
    <ErrorProvider>
      <ListHost>
        <ListCount />
      </ListHost>
    </ErrorProvider>
  );
  expect(ErrorProvider.error).toBe(null);
  expect(document.querySelector('#count')).toBeFalsy();

  list.value = { items: ['a', 'b'] };
  await container.$renderPromise$;
  expect(ErrorProvider.error).toBe(null);
  expect(document.querySelector('section #count')?.textContent).toBe('2');
});

it('holds content forwarded into a waiting host until it renders: a reader passed through a layout Slot renders once the value arrives', async () => {
  const Layout = component$(() => (
    <ListHost>
      <Slot />
    </ListHost>
  ));
  const { document, container, list } = await renderAndCancel(
    <ErrorProvider>
      <Layout>
        <ListCount />
      </Layout>
    </ErrorProvider>
  );
  expect(ErrorProvider.error).toBe(null);
  expect(document.querySelector('#count')).toBeFalsy();

  list.value = { items: ['a', 'b'] };
  await container.$renderPromise$;
  expect(ErrorProvider.error).toBe(null);
  expect(document.querySelector('section #count')?.textContent).toBe('2');
});

it('holds content projected while its host waits: a slotted reader added after the cancel renders once the value arrives', async () => {
  const App = component$(() => {
    return (
      <ErrorProvider>
        <ListHost>{scenario.show!.value && <ListCount />}</ListHost>
      </ErrorProvider>
    );
  });
  const show = createSignal(false);
  scenario.show = show;
  const { document, container, list } = await renderAndCancel(<App />);

  show.value = true;
  await container.$renderPromise$;
  expect(ErrorProvider.error).toBe(null);
  expect(document.querySelector('#count')).toBeFalsy();

  list.value = { items: ['a'] };
  await container.$renderPromise$;
  expect(ErrorProvider.error).toBe(null);
  expect(document.querySelector('section #count')?.textContent).toBe('1');
});

it('holds only unplaced content while a rendered host waits: placed content keeps updating and unplaced content renders once the value arrives', async () => {
  const list = createCancellableList();
  const load = createSignal(false);
  const tick = createSignal(0);
  const events: string[] = [];
  scenario.load = load;
  scenario.tick = tick;
  scenario.events = events;
  const SlotsHost = component$(() => {
    // Only the rerender reads the cancelled value, so the host renders once before it waits.
    const count = scenario.load!.value ? scenario.list!.value.items.length : 0;
    // No <Slot name="later" />, so the "later" content stays unplaced.
    return (
      <section>
        <p id="count">{count}</p>
        <Slot />
      </section>
    );
  });
  const Ticker = component$<{ name: string }>(({ name }) => {
    const tick = scenario.tick!.value;
    scenario.events!.push(`${name} ${tick}`);
    return <span>{tick}</span>;
  });
  const { document, container } = await domRender(
    <SlotsHost>
      <Ticker name="placed" />
      <Ticker q:slot="later" name="later" />
    </SlotsHost>
  );
  expect(events).toEqual(['placed 0', 'later 0']);

  // The host rerenders into the pending value while the content in both slots is dirty.
  load.value = true;
  tick.value = 1;
  await delay(0);
  list.abort();
  await container.$renderPromise$;
  tick.value = 2;
  await container.$renderPromise$;
  expect(document.querySelector('#count')?.textContent).toBe('0');
  expect(events).toEqual(['placed 0', 'later 0', 'placed 1', 'placed 2']);

  list.value = { items: ['a', 'b'] };
  await container.$renderPromise$;
  expect(document.querySelector('#count')?.textContent).toBe('2');
  expect(events).toEqual(['placed 0', 'later 0', 'placed 1', 'placed 2', 'later 2']);
});

it('cleans up projected content a waiting host holds when the host is removed: a ready visible task in unplaced content runs its cleanup', async () => {
  const list = createCancellableList();
  const show = createSignal(true);
  const load = createSignal(false);
  const tick = createSignal(0);
  const events: string[] = [];
  scenario.show = show;
  scenario.load = load;
  scenario.tick = tick;
  scenario.events = events;
  const WaitingHost = component$(() => {
    // Only the rerender reads the cancelled value, so the host renders once before it waits.
    const count = scenario.load!.value ? scenario.list!.value.items.length : 0;
    // No <Slot />, so the projected content stays unplaced.
    return <p id="count">{count}</p>;
  });
  const Projected = component$(() => {
    const tick = scenario.tick!.value;
    useVisibleTask$(
      ({ cleanup }) => {
        scenario.events!.push('ready');
        cleanup(() => {
          scenario.events!.push('cleanup');
        });
      },
      { strategy: 'document-ready' }
    );
    return <span>{tick}</span>;
  });
  const App = component$(() => {
    return (
      <>
        {scenario.show!.value && (
          <WaitingHost>
            <Projected />
          </WaitingHost>
        )}
      </>
    );
  });
  const { document, container } = await domRender(<App />);
  expect(events).toEqual(['ready']);

  // The host rerenders into the pending value while its projected content is dirty.
  load.value = true;
  tick.value = 1;
  await delay(0);
  list.abort();
  await container.$renderPromise$;
  expect(document.querySelector('#count')?.textContent).toBe('0');

  show.value = false;
  await container.$renderPromise$;
  expect(document.querySelector('#count')).toBeFalsy();
  expect(events).toEqual(['ready', 'cleanup']);
});

const InlineReader = () => {
  const count = scenario.list!.value.items.length;
  return <p id="inline">{count}</p>;
};

it('leaves no host waiting after a waiting inline component is removed: the walk stops checking for held content', async () => {
  const show = createSignal(true);
  const Wrapper = component$(() => (
    <div>
      <InlineReader />
    </div>
  ));
  const App = component$(() => <>{show.value && <Wrapper />}</>);
  const { container } = await renderAndCancel(<App />);

  show.value = false;
  await container.$renderPromise$;

  expect(hasWaitingHosts()).toBe(false);
});

it('reruns a computed that reads a cancelled value once it arrives', async () => {
  const Child = component$(() => {
    const count = useComputed$(() => scenario.list!.value.items.length);
    return <p id="count">{count.value}</p>;
  });
  const { document, container, list } = await renderAndCancel(<Child />);
  // The computed is bound in JSX, so only its text waits for the value.
  expect(document.querySelector('#count')?.textContent).toBe('');

  list.value = { items: ['a', 'b', 'c'] };
  await container.$renderPromise$;
  expect(document.querySelector('#count')?.textContent).toBe('3');
});

it('reruns a task that tracks a cancelled value once it arrives', async () => {
  const Child = component$(() => {
    useTask$(({ track }) => {
      const list = track(scenario.list!);
      scenario.runs.push(list.items.length);
    });
    return <p id="ready">ready</p>;
  });
  const { document, container, list } = await renderAndCancel(<Child />);
  expect(document.querySelector('#ready')?.textContent).toBe('ready');
  expect(scenario.runs).toEqual([]);

  list.value = { items: ['a'] };
  await container.$renderPromise$;
  expect(scenario.runs).toEqual([1]);
});

it('lets a write to another input finish while a computed waits for a cancelled value', async () => {
  const Child = component$(() => {
    const trigger = useSignal(0);
    scenario.trigger = trigger;
    const count = useComputed$(() => trigger.value + scenario.list!.value.items.length);
    return <p id="count">{count.value}</p>;
  });
  const { document, container, list } = await renderAndCancel(<Child />);
  expect(() => (scenario.trigger!.value = 1)).not.toThrow();

  list.value = { items: ['a'] };
  await container.$renderPromise$;
  expect(document.querySelector('#count')?.textContent).toBe('2');
});
