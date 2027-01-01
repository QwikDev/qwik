import {
  component$,
  createContextId,
  Slot,
  useContext,
  useContextProvider,
  useSignal,
  useTask$,
  useVisibleTask$,
  type JSXOutput,
  type Signal,
} from '@qwik.dev/core';
import {
  _getContextContainer,
  _openView,
  _usePendingOutlet,
  type _PendingView,
  type _SignalInternal,
} from '@qwik.dev/core/internal';
import { domRender, ssrRenderToDom, trigger, waitForDrain } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import * as logUtils from '../shared/utils/log';

type PageName = keyof typeof pages;

const Page = createContextId<Signal<PageName>>('page');

/** What a page waits for, and what the test observes. */
let gate: { wait: Promise<void>; open: () => void; entered: Promise<void>; enter: () => void };
let view: _PendingView;
let closed: boolean[];
let log: string[];

const resetGate = () => {
  let open!: () => void;
  let enter!: () => void;
  const wait = new Promise<void>((resolve) => (open = resolve));
  const entered = new Promise<void>((resolve) => (enter = resolve));
  gate = { wait, open, entered, enter };
};

/** Does what the router does once it has the code and the data of the next page. */
const openPage = (page: Signal<PageName>, next: PageName) => {
  const container = _getContextContainer()!;
  const internal = page as _SignalInternal<PageName>;
  const previous = internal.untrackedValue;
  view = _openView(container, (shown) => {
    closed.push(shown);
    if (!shown) {
      internal.untrackedValue = previous;
    }
  });
  page.value = next;
};

const Counter = component$(() => {
  const page = useContext(Page);
  const count = useSignal(0);
  return (
    <>
      <button id="count" onClick$={() => count.value++}>
        {count.value}
      </button>
      <button
        id="count-and-go"
        onClick$={() => {
          count.value++;
          openPage(page, 'B');
        }}
      />
    </>
  );
});

const List = component$(() => {
  const rows = useSignal(1);
  return (
    <>
      {rows.value > 1 ? <b id="first" /> : <i id="only" />}
      <button id="add" onClick$={() => rows.value++} />
      {Array.from({ length: rows.value }, (_, row) => (
        <span key={row} id={'row' + row} />
      ))}
    </>
  );
});

const Waiting = component$(() => {
  log.push('render');
  if (log.length === 1) {
    gate.enter();
    throw gate.wait;
  }
  return <p id="b">B</p>;
});

const Slow = component$(() => {
  useTask$(async () => {
    gate.enter();
    await gate.wait;
    log.push('B task');
  });
  return <p id="b">B</p>;
});

const Watched = component$(() => {
  useVisibleTask$(({ cleanup }) => {
    log.push('A visible');
    cleanup(() => {
      log.push('A cleaned');
    });
  });
  return <p id="a">A</p>;
});

const Broken = component$(() => {
  useTask$(async () => {
    gate.enter();
    await gate.wait;
    throw new Error('B is broken');
  });
  return <p id="b">B</p>;
});

const Section = component$(() => (
  <section id="section">
    <Slot />
  </section>
));

/** One place creates every layout, as in the router, so a shared layout stays. */
const inSection = (children: JSXOutput) => <Section>{children}</Section>;

const pages = {
  A: () => <Counter />,
  B: () => <Slow />,
  list: () => <List />,
  watched: () => <Watched />,
  siblings: () => <Counter />,
  counterInSection: () => inSection(<Counter />),
  broken: () => <Broken />,
  nested: () => inSection(<Slow />),
  waiting: () => inSection(<Waiting />),
  inline: () => <InlinePage />,
};

const InlinePage = () => (
  <>
    <Slow />
  </>
);

const Outlet = component$(() => {
  const page = useContext(Page);
  _usePendingOutlet();
  return (
    <>
      {page.value === 'siblings' && <Watched />}
      {pages[page.value]()}
      <hr />
    </>
  );
});

const App = component$<{ start?: PageName; next?: PageName }>(({ start = 'A', next = 'B' }) => {
  const page = useSignal<PageName>(start);
  const footer = useSignal('footer');
  useContextProvider(Page, page);
  return (
    <main>
      <button id="go" onClick$={() => openPage(page, next)} />
      <button id="plain" onClick$={() => (page.value = next)} />
      <button id="footer-swap" onClick$={() => (footer.value = 'other')} />
      <Outlet />
      {footer.value === 'footer' ? <footer id="footer" /> : <aside id="other" />}
    </main>
  );
});

const ids = (parent: Element) =>
  Array.from(parent.children, (child) => child.id || child.localName).slice(3);

describe.each([{ render: domRender }, { render: ssrRenderToDom }])('$render.name', ({ render }) => {
  /** Opens page B and stops while it waits. */
  async function start(props: { start?: PageName; next?: PageName } = {}, button = 'go') {
    resetGate();
    closed = [];
    log = [];
    const { document, container } = await render(<App {...props} />);
    const click = (id: string) =>
      trigger(document.body, '#' + id, 'click', {}, { waitForIdle: false });
    const text = (id: string) => document.getElementById(id)?.textContent;
    const main = document.querySelector('main')!;
    await trigger(document.body, '#a', 'qvisible');
    await click(button);
    await gate.entered;
    const finish = async () => {
      gate.open();
      await waitForDrain(container);
    };
    return { document, container, main, click, text, finish };
  }

  describe('page A while B waits', () => {
    it('stays interactive', async () => {
      const { click, text, finish } = await start();
      await click('count');
      await vi.waitFor(() => expect(text('count')).toBe('1'));
      expect(text('b')).toBeUndefined();
      expect(closed).toEqual([]);
      await finish();
      expect(text('count')).toBeUndefined();
      expect(text('b')).toBe('B');
      expect(closed).toEqual([true]);
    });

    it('shows an update made by the click that navigates', async () => {
      const { text, finish } = await start({}, 'count-and-go');
      await vi.waitFor(() => expect(text('count')).toBe('1'));
      expect(text('b')).toBeUndefined();
      await finish();
      expect(text('b')).toBe('B');
    });
  });

  describe('showing B', () => {
    it('keeps the counter and its sibling until the next page replaces them', async () => {
      const { main, click, text, finish } = await start({ start: 'siblings' });
      expect(ids(main)).toEqual(['a', 'count', 'count-and-go', 'hr', 'footer']);
      await click('count');
      await vi.waitFor(() => expect(text('count')).toBe('1'));
      expect(log).toEqual(['A visible']);
      await finish();
      expect(ids(main)).toEqual(['b', 'hr', 'footer']);
      expect(log).toEqual(['A visible', 'B task', 'A cleaned']);
    });

    it.each([
      ['a component', 'B', ['b', 'hr', 'footer']],
      ['a layout around the page', 'nested', ['section', 'hr', 'footer']],
      ['an inline component', 'inline', ['b', 'hr', 'footer']],
    ] as const)('puts %s between its siblings', async (_, next, expected) => {
      const { main, finish } = await start({ next });
      expect(ids(main)).toEqual(['count', 'count-and-go', 'hr', 'footer']);
      await finish();
      expect(ids(main)).toEqual(expected);
    });

    it('replaces the page inside a layout that stays', async () => {
      const { document, main, click, text, finish } = await start({
        start: 'counterInSection',
        next: 'nested',
      });
      const section = document.getElementById('section');
      expect(text('b')).toBeUndefined();
      await click('count');
      await vi.waitFor(() => expect(text('count')).toBe('1'));
      await finish();
      expect(ids(main)).toEqual(['section', 'hr', 'footer']);
      expect(document.getElementById('section')).toBe(section);
      expect(section!.innerHTML).toContain('id="b"');
      expect(text('count')).toBeUndefined();
      expect(closed).toEqual([true]);
    });

    it('keeps the order when A changes its own list during the wait', async () => {
      const { main, click, finish } = await start({ start: 'list' });
      expect(ids(main)).toEqual(['only', 'add', 'row0', 'hr', 'footer']);
      await click('add');
      await vi.waitFor(() =>
        expect(ids(main)).toEqual(['first', 'add', 'row0', 'row1', 'hr', 'footer'])
      );
      await finish();
      expect(ids(main)).toEqual(['b', 'hr', 'footer']);
    });

    it('keeps the order when the layout replaces the element after the outlet', async () => {
      const { main, click, finish } = await start();
      await click('footer-swap');
      await vi.waitFor(() => expect(ids(main)).toEqual(['count', 'count-and-go', 'hr', 'other']));
      await finish();
      expect(ids(main)).toEqual(['b', 'hr', 'other']);
    });

    it('runs the cleanup of A after the tasks of B', async () => {
      const { finish } = await start({ start: 'watched' });
      expect(log).toEqual(['A visible']);
      await finish();
      expect(log).toEqual(['A visible', 'B task', 'A cleaned']);
    });
  });

  describe('cancelling B', () => {
    it('GIVEN a component waiting for data WHEN the data arrives THEN it does not run again', async () => {
      const { finish } = await start({ next: 'waiting' });
      view.cancel();
      await finish();
      expect(log).toEqual(['render']);
    });

    it('preserves both siblings when navigation is cancelled', async () => {
      const { main, click, text, finish } = await start({ start: 'siblings' });
      view.cancel();
      await finish();
      expect(ids(main)).toEqual(['a', 'count', 'count-and-go', 'hr', 'footer']);
      await click('count');
      await vi.waitFor(() => expect(text('count')).toBe('1'));
      expect(log).not.toContain('A cleaned');
    });

    it('leaves the nodes and the counter of A', async () => {
      const { document, container, main, click, text, finish } = await start();
      const button = document.getElementById('count');
      await click('count');
      await vi.waitFor(() => expect(text('count')).toBe('1'));
      view.cancel();
      expect(closed).toEqual([false]);
      await finish();
      expect(ids(main)).toEqual(['count', 'count-and-go', 'hr', 'footer']);
      expect(document.getElementById('count')).toBe(button);
      await trigger(document.body, '#count', 'click');
      expect(text('count')).toBe('2');
      expect(container.$pendingCount$).toBe(0);
    });

    it('opens B again after a cancel', async () => {
      const { main, click, finish } = await start();
      view.cancel();
      resetGate();
      await click('go');
      await gate.entered;
      expect(ids(main)).toEqual(['count', 'count-and-go', 'hr', 'footer']);
      await finish();
      expect(ids(main)).toEqual(['b', 'hr', 'footer']);
      expect(closed).toEqual([false, true]);
    });
  });

  describe('a failing B', () => {
    it('leaves A as it was', async () => {
      const logged = vi.spyOn(logUtils, 'logErrorAndThrowAsync').mockReturnValue(null!);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { document, container, main, text, finish } = await start({ next: 'broken' });
      const button = document.getElementById('count');
      await finish();
      expect(logged).toHaveBeenCalledTimes(1);
      vi.restoreAllMocks();
      expect(closed).toEqual([false]);
      expect(ids(main)).toEqual(['count', 'count-and-go', 'hr', 'footer']);
      expect(document.getElementById('count')).toBe(button);
      await trigger(document.body, '#count', 'click');
      expect(text('count')).toBe('1');
      expect(container.$pendingCount$).toBe(0);
    });
  });

  describe('outside a navigation', () => {
    it('removes A at once for a plain condition', async () => {
      const { click, text, finish } = await start({}, 'plain');
      await click('count');
      expect(text('count')).toBe('0');
      await finish();
      expect(text('count')).toBeUndefined();
      expect(text('b')).toBe('B');
      expect(closed).toEqual([]);
    });
  });
});
