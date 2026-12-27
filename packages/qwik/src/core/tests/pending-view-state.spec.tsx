import {
  component$,
  createContextId,
  useComputed$,
  useContext,
  useContextProvider,
  useSerializer$,
  useSignal,
  useStore,
  useTask$,
  type ComputedSignal,
  type Signal,
} from '@qwik.dev/core';
import {
  _getContextContainer,
  _openView,
  _usePendingOutlet,
  type _ComputedSignalImpl,
  type _PendingView,
  type _SignalImpl,
  type _SignalInternal,
} from '@qwik.dev/core/internal';
import { domRender, ssrRenderToDom, trigger, waitForDrain } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { getStoreHandler } from '../reactive-primitives/impl/store';

type State = {
  page: Signal<string>;
  location: { url: string; hash?: string };
  loader: ComputedSignal<string>;
  status: Signal<string>;
  profile: ComputedSignal<string>;
  cart: { quantity?: number; coupon?: string; items: number[] };
  title: ComputedSignal<{ text: string }>;
  heading: ComputedSignal<string>;
  /** Nobody reads these two before the click. */
  late: ComputedSignal<string>;
  label: Signal<Label>;
  count: Signal<number>;
  double: ComputedSignal<number>;
};
type Gate<T> = { promise: Promise<T>; open: (value: T) => void };

const App = createContextId<State>('app');

const createGate = <T,>(): Gate<T> => {
  let open!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (open = resolve));
  return { promise, open };
};

class Label {
  constructor(public url: string) {}
}

/** What the test controls, and what the components report. */
let request: Gate<string>;
let refresh: Gate<string>;
let release: Gate<void>;
let entered: Gate<void>;
let onEnterB: ((state: State, track: (read: () => boolean) => boolean) => void) | undefined;
let loadProfile: (track: (read: () => string) => string) => Promise<string>;
let menu: Gate<void> | undefined;
let view: _PendingView;
/** The state of the running app. */
let held: State;
let reads: Record<string, unknown>;
let runs: string[];
let requests: number;
let bRenders: number;
let bDone: Promise<void>;

const load = (info: unknown) => {
  requests++;
  return (info as { request?: Promise<string> })?.request ?? 'data1';
};

/** Does what the router does once it has the code of the next page. */
const openPage = (state: State, page: string) => {
  const url = '/' + page;
  held = state;
  view = _openView(_getContextContainer()!, (shown) => {
    runs.push(shown ? 'shown ' + url : 'cancelled ' + url);
    if (!shown) {
      (state.page as _SignalInternal<string>).untrackedValue = 'a';
    }
  });
  view.split(state.location, { url });
  view.run(() => {
    state.loader.invalidate({ request: request.promise });
    void state.loader.pending;
  });
  state.page.value = page;
};

const read = ({ location, loader }: State) =>
  `${location.url} ${loader.value} ${loader.pending} ${loader.error}`;

const PageA = component$(() => {
  const state = useContext(App);
  const count = useSignal(0);
  useTask$(({ track }) => {
    runs.push('A ' + track(() => state.location.url));
  });
  return (
    <>
      <button id="count" onClick$={() => count.value++}>
        {count.value}
      </button>
      <button id="total" onClick$={() => state.count.value++}>
        {state.location.url} {state.count.value}
      </button>
      <button
        id="read"
        onClick$={async () => {
          reads.sync = read(state);
          reads.titles = state.title.value === state.title.value;
          reads.title = state.title.value.text;
          reads.heading = state.heading.value;
          await Promise.resolve();
          reads.afterAwait = state.location.url;
        }}
      />
      <button
        id="late"
        onClick$={() => {
          reads.late = state.late.value;
          reads.label = state.label.value;
        }}
      />
      <p id="a">
        {state.title.value.text} {state.heading.value}
      </p>
    </>
  );
});

/** Waits for its task and for its data. */
const PageB = component$(() => {
  const state = useContext(App);
  bRenders++;
  useTask$(async ({ track }) => {
    reads.bTracked = track(() => state.location.url);
    reads.bValue = state.loader.value;
    reads.bTitles = state.title.value === state.title.value;
    reads.bTitle = state.title.value.text;
    reads.bHeading = state.heading.value;
    reads.bLate = state.late.value;
    reads.bLabel = state.label.value.url;
    onEnterB?.(state, track);
    entered.open();
    await release.promise;
    reads.bAfterAwait = track(() => `${state.location.url} ${state.loader.value}`);
  });
  return (
    <p id="b" data-url={state.location.url} data-done={state.count.value ? '' : undefined}>
      {state.location.url} {state.loader.value} {state.title.value.text} double {state.double.value}
    </p>
  );
});

const Url = component$(() => <i>{useContext(App).location.url}</i>);

/** Drops a component that reads the location once the count changes. */
const Shrinking = component$(() => (
  <>
    {useContext(App).count.value ? null : <Url />}
    <PageB />
  </>
));

/** Shows its loading state instead of waiting. */
const Streamed = component$(() => {
  const state = useContext(App);
  useTask$(async () => {
    reads.streamedPending = state.loader.pending;
    reads.streamedStatus = state.status.value;
    reads.bSettled = false;
    bDone = state.loader.promise().then(() => {
      reads.bSettled = true;
    });
    entered.open();
    await release.promise;
  });
  return <p id="b">{state.loader.pending ? 'loading' : state.loader.value}</p>;
});

const Product = component$(() => {
  const state = useContext(App);
  return (
    <p id="product">
      {state.location.url} {state.loader.pending ? 'loading' : state.loader.value}
    </p>
  );
});

const Outlet = component$(() => {
  const page = useContext(App).page.value;
  _usePendingOutlet();
  return page === 'a' ? (
    <PageA />
  ) : page === 'b' ? (
    <PageB />
  ) : page === 'streamed' ? (
    <Streamed />
  ) : page === 'shrinking' ? (
    <Shrinking />
  ) : (
    <Product />
  );
});

const Menu = component$(() => {
  const state = useContext(App);
  const active = useSignal('');
  useTask$(async ({ track }) => {
    const url = track(() => state.location.url);
    runs.push('menu ' + url);
    await menu?.promise;
    active.value = url;
  });
  return (
    <nav>
      <i id="active">{state.location.url}</i>
      <i id="slow-active">{active.value}</i>
      <i id="layout-data">{state.loader.value}</i>
      <i id="layout-status">{state.status.value}</i>
    </nav>
  );
});

const Layout = component$<{ start?: string }>(({ start = 'a' }) => {
  const page = useSignal(start);
  const location = useStore({ url: '/' + start });
  const count = useSignal(0);
  const loader = useComputed$<string>(async ({ info }) => load(info));
  const status = useComputed$(() => (loader.pending ? 'loading' : 'ready'));
  const profile = useComputed$(({ track }) => loadProfile(track));
  const cart = useStore<State['cart']>({ quantity: 0, items: [1] });
  const title = useComputed$(() => ({ text: loader.value + count.value }));
  const heading = useComputed$(() => title.value.text.toUpperCase());
  const late = useComputed$(() => 'late ' + loader.value);
  const double = useComputed$(() => count.value * 2);
  const label = useSerializer$(() => ({
    deserialize: () => new Label(location.url),
    update: (current: Label) => {
      current.url = location.url;
      return current;
    },
  }));
  const app: State = {
    page,
    location,
    loader: loader as ComputedSignal<string>,
    status,
    profile,
    cart,
    title,
    heading,
    late,
    count,
    double,
    label,
  };
  useContextProvider(App, app);
  return (
    <>
      <button id="go" onClick$={() => openPage(app, 'b')} />
      <button id="go-a" onClick$={() => openPage(app, 'a')} />
      <button id="go-streamed" onClick$={() => openPage(app, 'streamed')} />
      <button id="go-shrinking" onClick$={() => openPage(app, 'shrinking')} />
      <button id="go-product" onClick$={() => openPage(app, 'product2')} />
      <button
        id="refresh"
        onClick$={() => (loader as any).invalidate({ request: refresh.promise })}
      />
      <Menu />
      <Outlet />
    </>
  );
});

describe.each([{ render: domRender }, { render: ssrRenderToDom }])('$render.name', ({ render }) => {
  async function open(start?: string) {
    request = createGate();
    refresh = createGate();
    release = createGate();
    entered = createGate();
    onEnterB = undefined;
    menu = undefined;
    reads = {};
    runs = [];
    requests = bRenders = 0;
    const { document, container } = await render(<Layout start={start} />);
    const click = (id: string) =>
      trigger(document.body, '#' + id, 'click', {}, { waitForIdle: false });
    const text = (id: string) => document.getElementById(id)?.textContent;
    const drain = () => waitForDrain(container);
    const shows = (id: string, expected: string) =>
      vi.waitFor(() => expect(text(id)).toBe(expected));
    expect(text('layout-data')).toBe('data1');
    runs = [];
    requests = 0;
    return { document, container, click, text, shows, drain };
  }

  /** Page A is visible and page B waits for its task, with its data loaded. */
  async function startB(onEnter?: typeof onEnterB) {
    const app = await open();
    onEnterB = onEnter;
    await app.click('go');
    request.open('data2');
    await entered.promise;
    return app;
  }

  async function finishB(app: Awaited<ReturnType<typeof open>>) {
    release.open();
    await app.drain();
  }

  describe('page A while B waits', () => {
    it('keeps its location when it renders again', async () => {
      const { click, shows } = await startB();
      await click('total');
      await shows('total', '/a 1');
    });

    it('reads its own data in a click handler', async () => {
      const app = await startB();
      await app.click('read');
      expect(reads.sync).toBe('/a data1 false undefined');
      expect(app.text('active')).toBe('/a');
      expect(app.text('layout-data')).toBe('data1');
    });

    it('reads the visible page after an await in a click handler', async () => {
      const app = await startB();
      await app.click('read');
      await vi.waitFor(() => expect(reads.afterAwait).toBe('/a'));
    });

    it('keeps the loader while the request of B is running', async () => {
      const { click, text } = await open();
      await click('go');
      await click('read');
      expect(reads.sync).toBe('/a data1 false undefined');
      expect(text('layout-data')).toBe('data1');
    });

    it('runs no task because of B', async () => {
      const app = await startB();
      await app.click('count');
      await app.shows('count', '1');
      expect(runs).toEqual([]);
      await finishB(app);
      expect(runs).toEqual(['shown /b', 'menu /b']);
    });

    it('shares app state with B', async () => {
      const app = await startB();
      await app.click('total');
      await app.shows('total', '/a 1');
      await finishB(app);
      expect(app.text('b')).toContain('double 2');
    });
  });

  describe('page B', () => {
    it('shows attributes from the new page on first render', async () => {
      const app = await startB(({ count }) => {
        count.value = 1;
      });
      await finishB(app);
      const page = app.document.getElementById('b')!;
      expect(page.getAttribute('data-url')).toBe('/b');
      expect(page.getAttribute('data-done')).toBe('');
    });

    it('reads its own data, with track after an await', async () => {
      const app = await startB();
      expect(reads.bTracked).toBe('/b');
      expect(reads.bValue).toBe('data2');
      await finishB(app);
      expect(reads.bAfterAwait).toBe('/b data2');
      expect(app.text('b')).toBe('/b data2 data20 double 0');
    });

    it('waits for its data and shows nothing of A', async () => {
      const { click, text, drain } = await open();
      release.open();
      await click('go');
      await vi.waitFor(() => expect(requests).toBe(1));
      expect(text('b')).toBeUndefined();
      expect(reads.bValue).toBeUndefined();
      request.open('data2');
      await drain();
      expect(reads.bValue).toBe('data2');
      expect(text('b')).toContain('/b data2');
    });

    it('waits for its own request with promise()', async () => {
      const app = await open();
      await app.click('go-streamed');
      await entered.promise;
      await new Promise((resolve) => setTimeout(resolve));
      expect(reads.bSettled).toBe(false);
      expect(held.loader.value).toBe('data1');
      request.open('data2');
      await bDone;
      expect(reads.bSettled).toBe(true);
      expect(held.loader.value).toBe('data1');
      await finishB(app);
      expect(held.loader.value).toBe('data2');
    });

    it('isolates a computed that only reads the pending state of the loader', async () => {
      const app = await open();
      expect(app.text('layout-status')).toBe('ready');
      await app.click('go-streamed');
      await entered.promise;
      expect(reads.streamedPending).toBe(true);
      expect(reads.streamedStatus).toBe('loading');
      expect(app.text('layout-status')).toBe('ready');
      expect(app.text('layout-data')).toBe('data1');
      release.open();
      await app.shows('layout-status', 'loading');
      request.open('data2');
      await app.shows('layout-status', 'ready');
      await app.drain();
    });

    it('updates the pending heading when B triggers its own title', async () => {
      const app = await startB(({ title, heading }) => {
        title.value.text = 'changed';
        title.trigger();
        reads.updatedHeading = heading.value;
      });
      expect(reads.updatedHeading).toBe('CHANGED');
      expect(held.heading.value).toBe('DATA10');
      await finishB(app);
      expect(held.heading.value).toBe('CHANGED');
    });

    it('updates a computed first read by B before B writes its input', async () => {
      const app = await startB(({ count, double }) => {
        reads.before = double.value;
        count.value = 10;
        reads.after = double.value;
      });
      expect(held.double.value).toBe(0);
      await finishB(app);
      expect(reads).toMatchObject({ before: 0, after: 20 });
      expect(held.double.value).toBe(20);
    });

    it.each(['signal', 'store'])(
      'refreshes an observed request when B writes a %s',
      async (kind) => {
        const response = createGate<void>();
        const inputs: number[] = [];
        loadProfile = () => {
          const input = kind === 'signal' ? held.count.value : held.cart.quantity!;
          inputs.push(input);
          return response.promise.then(() => String(input));
        };
        const app = await startB(({ count, cart, profile }, track) => {
          reads.pending = track(() => profile.pending);
          if (kind === 'signal') {
            count.value = 10;
          } else {
            cart.quantity = 10;
          }
        });
        const started = inputs.slice();
        await finishB(app);
        response.open();
        await held.profile.promise();
        expect(held.profile.value).toBe('10');
        expect(started).toEqual([0, 10]);
        expect(inputs).toEqual([0, 10]);
      }
    );

    it('does not restart a request for an unchanged input', async () => {
      const response = createGate<string>();
      loadProfile = vi.fn(() => {
        void held.count.value;
        void held.cart.quantity;
        return response.promise;
      });
      const app = await startB(({ count, cart, profile }) => {
        reads.pending = profile.pending;
        count.value = 0;
        cart.quantity = 0;
        reads.updated = profile.pending;
      });
      await finishB(app);
      response.open('shared');
      await held.profile.promise();
      expect(held.profile.value).toBe('shared');
      expect(loadProfile).toHaveBeenCalledTimes(1);
    });

    it.each(['show', 'cancel'])(
      'keeps concurrent requests separate until we %s B',
      async (outcome) => {
        const first = createGate<string>();
        const second = createGate<string>();
        const inputs: string[] = [];
        loadProfile = () => {
          const url = held.location.url;
          inputs.push(url);
          return (url === '/a' ? first : second).promise;
        };
        const app = await startB(({ profile }) => {
          reads.pending = profile.pending;
        });
        const visible = held.profile.promise();
        expect(inputs).toEqual(['/b', '/a']);
        if (outcome === 'cancel') {
          view.cancel();
        }
        await finishB(app);
        first.open('A');
        second.open('B');
        await visible;
        await held.profile.promise();
        expect(held.profile.value).toBe(outcome === 'cancel' ? 'A' : 'B');
        expect(inputs).toEqual(['/b', '/a']);
      }
    );

    it('resolves a dependency first tracked after await against its own page', async () => {
      const response = createGate<void>();
      const urls: string[] = [];
      const finish = createGate<void>();
      loadProfile = async (track) => {
        await response.promise;
        const url = track(() => held.location.url);
        urls.push(url);
        if (url === '/b') {
          await finish.promise;
        }
        return url;
      };
      const app = await startB(({ profile }) => {
        reads.pending = profile.pending;
      });
      const visible = held.profile.promise();
      response.open();
      try {
        await vi.waitFor(() => expect(urls).toEqual(['/b', '/a']));
        await visible;
        expect(held.profile.value).toBe('/a');
      } finally {
        finish.open();
      }
      await finishB(app);
      expect(held.profile.value).toBe('/b');
    });

    it('shares one request when B reads an unrelated async computed before A', async () => {
      const response = createGate<string>();
      loadProfile = vi.fn(() => response.promise);
      const app = await startB(({ profile }) => {
        reads.profilePending = profile.pending;
      });
      expect(reads.profilePending).toBe(true);
      expect(loadProfile).toHaveBeenCalledTimes(1);
      const pending = held.profile.promise();
      response.open('profile');
      await pending;
      expect(held.profile.value).toBe('profile');
      await finishB(app);
      expect(held.profile.value).toBe('profile');
      expect(loadProfile).toHaveBeenCalledTimes(1);
    });
  });

  describe('writes from B', () => {
    const edit = ({ count, cart }: State) => {
      count.value = 1;
      cart.quantity = 1;
      reads.edits = [count.value, cart.quantity];
    };

    it.each(['show', 'cancel'])('keeps edits private until we %s B', async (outcome) => {
      const app = await startB(edit);
      expect(reads.edits).toEqual([1, 1]);
      expect([held.count.value, held.cart.quantity]).toEqual([0, 0]);
      if (outcome === 'cancel') {
        view.cancel();
      }
      await finishB(app);
      const expected = outcome === 'show' ? 1 : 0;
      expect([held.count.value, held.cart.quantity]).toEqual([expected, expected]);
      expect((held.count as _SignalImpl).$pendingView$).toBeUndefined();
      expect((held.loader as _ComputedSignalImpl<string>).$pendingView$).toBeUndefined();
      expect(getStoreHandler(held.cart)!.$pendingView$).toBeUndefined();
      expect(getStoreHandler(held.location)!.$pendingView$).toBeUndefined();
    });

    it('keeps newer edits from A when B already has a copy', async () => {
      const app = await startB(edit);
      expect(reads.edits).toEqual([1, 1]);
      held.count.value = 2;
      held.cart.quantity = 2;
      await finishB(app);
      expect([held.count.value, held.cart.quantity]).toEqual([2, 2]);
      expect(app.text('b')).toContain('double 4');
    });

    it('keeps edits on A to fields outside the navigation', async () => {
      const app = await startB(({ cart }) => {
        cart.coupon = 'sale';
      });
      held.location.hash = '#top';
      delete held.cart.quantity;
      await finishB(app);
      expect(held.location).toEqual({ url: '/b', hash: '#top' });
      expect(held.cart).toEqual({ coupon: 'sale', items: [1] });
    });

    it('publishes deletions and a shorter array when B is shown', async () => {
      const app = await startB(({ cart }) => {
        delete cart.quantity;
        cart.items.pop();
        reads.cart = [cart.quantity, Object.keys(cart), cart.items.length];
      });
      expect(reads.cart).toEqual([undefined, ['items'], 0]);
      expect(held.cart).toEqual({ quantity: 0, items: [1] });
      await finishB(app);
      expect(held.cart).toEqual({ items: [] });
    });

    it.each(['show', 'cancel'])(
      'keeps both pages’ pushes separate until we %s B',
      async (outcome) => {
        const app = await startB(({ cart }) => {
          cart.items.push(2);
          reads.items = [...cart.items];
        });
        const items = held.cart.items;
        expect(reads.items).toEqual([1, 2]);
        expect(items).toEqual([1]);
        expect(items.push(3)).toBe(2);
        expect(items).toEqual([1, 3]);
        if (outcome === 'cancel') {
          view.cancel();
        }
        await finishB(app);
        expect(held.cart.items).toBe(items);
        expect(items).toEqual(outcome === 'show' ? [1, 2, 3] : [1, 3]);
      }
    );

    it('keeps a deletion private and discards it when B is cancelled', async () => {
      const app = await startB(({ cart }) => {
        delete cart.quantity;
        reads.hasQuantity = 'quantity' in cart;
      });
      expect(reads.hasQuantity).toBe(false);
      expect.soft(held.cart.quantity).toBe(0);
      view.cancel();
      await finishB(app);
      expect(held.cart.quantity).toBe(0);
    });

    it('discards an array push when B is cancelled', async () => {
      const app = await startB(({ cart }) => {
        cart.items.push(2);
        reads.items = [...cart.items];
      });
      expect(reads.items).toEqual([1, 2]);
      expect.soft(held.cart.items).toEqual([1]);
      view.cancel();
      await finishB(app);
      expect(held.cart.items).toEqual([1]);
    });

    it('includes a new store key in membership checks and enumeration only on B', async () => {
      const app = await startB(({ cart }) => {
        cart.coupon = 'sale';
        reads.coupon = [cart.coupon, 'coupon' in cart, Object.keys(cart).includes('coupon')];
      });
      expect.soft(reads.coupon).toEqual(['sale', true, true]);
      expect('coupon' in held.cart).toBe(false);
      expect(Object.keys(held.cart)).not.toContain('coupon');
      await finishB(app);
      expect(held.cart.coupon).toBe('sale');
    });
  });

  describe('a computed of navigation data', () => {
    it('gives each page one object', async () => {
      const app = await startB();
      await app.click('read');
      expect(reads).toMatchObject({ titles: true, title: 'data10' });
      expect(reads).toMatchObject({ bTitles: true, bTitle: 'data20' });
    });

    it('follows other state on A', async () => {
      const app = await startB();
      await app.click('total');
      await app.shows('a', 'data11 DATA11');
      await finishB(app);
      expect(app.text('b')).toContain('/b data2 data21');
    });

    it('follows a computed of a computed', async () => {
      const app = await startB();
      await app.click('read');
      expect(reads).toMatchObject({ heading: 'DATA10', bHeading: 'DATA20' });
    });

    it('gives A its own result when A is the first to read it', async () => {
      const { click, drain } = await open();
      await click('go');
      await click('late');
      expect(reads.late).toBe('late data1');
      request.open('data2');
      release.open();
      await drain();
      expect(reads.bLate).toBe('late data2');
    });

    it('gives each page its own object of a serializer signal', async () => {
      const app = await open();
      await app.click('go');
      await app.click('late');
      request.open('data2');
      await finishB(app);
      expect(reads.bLabel).toBe('/b');
      expect(reads.label).toEqual(new Label('/a'));
      expect(held.label.value).toEqual(new Label('/b'));
    });

    it('gives B its own data when B is the first to read a serializer signal', async () => {
      await startB();
      expect(reads.bLabel).toBe('/b');
    });

    it('keeps A separate when B reads first', async () => {
      const app = await startB();
      await app.click('late');
      expect(reads).toMatchObject({ late: 'late data1', bLate: 'late data2' });
      view.cancel();
      await app.click('late');
      expect(reads.late).toBe('late data1');
    });
  });

  describe('showing B', () => {
    it('tells the layout in the same run as B', async () => {
      const app = await startB();
      const seen: string[] = [];
      const observe = () => {
        const isB = app.text('b') !== undefined;
        seen.push(`${isB ? 'B' : 'A'} ${app.text('active')} ${app.text('layout-data')}`);
      };
      release.open();
      // Every macrotask is a chance for the browser to paint.
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setTimeout(resolve));
        observe();
      }
      expect(new Set(seen)).toEqual(new Set(['B /b data2']));
    });

    it('does not wait for a slow task of the layout', async () => {
      const app = await startB();
      menu = createGate();
      release.open();
      await vi.waitFor(() => expect(app.text('b')).toContain('/b data2'));
      expect(app.text('slow-active')).toBe('/a');
      menu.open();
      await app.shows('slow-active', '/b');
    });

    it('renders B once', async () => {
      const app = await startB();
      expect(bRenders).toBe(1);
      await finishB(app);
      expect(bRenders).toBe(1);
      expect(requests).toBe(1);
      expect(app.text('b')).toBe('/b data2 data20 double 0');
    });

    it('keeps B and the layout subscribed to the original store', async () => {
      const app = await startB();
      await finishB(app);
      held.location.url = '/changed';
      await app.drain();
      expect(app.text('active')).toBe('/changed');
      expect(app.text('b')).toContain('/changed ');
    });

    it('updates B and the layout after that', async () => {
      const app = await startB();
      await finishB(app);
      await app.click('refresh');
      refresh.open('data3');
      await app.shows('layout-data', 'data3');
      await app.drain();
      expect(app.text('b')).toBe('/b data3 data30 double 0');
    });

    it('keeps the request of a streamed loader', async () => {
      const app = await open();
      await app.click('go-streamed');
      await entered.promise;
      release.open();
      await app.shows('b', 'loading');
      expect(app.text('active')).toBe('/streamed');
      request.open('data2');
      await app.shows('b', 'data2');
      await app.shows('layout-data', 'data2');
    });

    it('updates the same page in place', async () => {
      const app = await open('product1');
      const product = app.document.getElementById('product');
      expect(product!.textContent).toBe('/product1 data1');
      await app.click('go-product');
      await app.shows('active', '/product2');
      expect(product!.textContent).toBe('/product2 loading');
      expect(held.loader.value).toBe('data1');
      request.open('data2');
      await app.shows('product', '/product2 data2');
      expect(app.document.getElementById('product')).toBe(product);
      expect(app.text('layout-data')).toBe('data2');
      expect(runs).toEqual(['shown /product2', 'menu /product2']);
    });
  });

  it('leaves no copy and no subscriber behind after 20 navigations', async () => {
    const app = await open();
    const count = () => {
      const signals = [held.loader, held.title, held.heading, held.count] as any[];
      return signals.map((signal) => [
        Object.keys(signal).filter((key) => !key.startsWith('$')),
        signal.$effects$?.size,
        signal.$loadingEffects$?.size ?? 0,
        signal.$errorEffects$?.size ?? 0,
      ]);
    };
    const visit = async (button: string, data: string) => {
      release = createGate();
      request = createGate();
      release.open();
      request.open(data);
      await app.click(button);
      await app.shows('layout-data', data);
      await app.drain();
    };
    await visit('go', 'b0');
    await visit('go-a', 'a0');
    const before = count();
    for (let i = 1; i <= 10; i++) {
      await visit('go', 'b' + i);
      await visit('go-a', 'a' + i);
    }
    expect(count()).toEqual(before);
    expect(before.flatMap(([own]) => own)).toEqual([]);
    expect(app.container.$pendingView$).toBeNull();
  });

  it('leaves no subscriber behind when a part of B goes away during the wait', async () => {
    const countSubscribers = async (goesAway: boolean) => {
      const app = await open();
      if (!goesAway) {
        await app.click('total');
        await app.drain();
      }
      await app.click('go-shrinking');
      request.open('data2');
      await entered.promise;
      if (goesAway) {
        await app.click('total');
      }
      await finishB(app);
      expect(app.text('b')).toContain('/shrinking data2');
      return getStoreHandler(held.location)!.$effects$!.get('url')!.size;
    };
    expect(await countSubscribers(true)).toBe(await countSubscribers(false));
  });

  describe('cancelling B', () => {
    it('does not resubscribe a cancelled task when it resumes after await', async () => {
      const app = await open();
      const subscriberCounts = () => [
        getStoreHandler(held.location)!.$effects$!.get('url')!.size,
        (held.loader as _ComputedSignalImpl<string>).$effects$!.size,
      ];
      let before: number[] | undefined;
      for (let i = 0; i < 5; i++) {
        request = createGate();
        release = createGate();
        entered = createGate();
        reads.bAfterAwait = undefined;
        await app.click('go');
        request.open('data2');
        await entered.promise;
        view.cancel();
        before ??= subscriberCounts();
        await finishB(app);
        expect(reads.bAfterAwait).toBeDefined();
      }
      expect(subscriberCounts()).toEqual(before);
    });

    it('leaves A as it was', async () => {
      const app = await startB();
      view.cancel();
      await finishB(app);
      await app.click('read');
      expect(reads).toMatchObject({
        sync: '/a data1 false undefined',
        title: 'data10',
        heading: 'DATA10',
      });
      await vi.waitFor(() => expect(reads.afterAwait).toBe('/a'));
      expect(app.text('a')).toBe('data10 DATA10');
      expect(app.text('layout-data')).toBe('data1');
      expect(runs).toEqual(['cancelled /b']);
      await app.click('total');
      await app.shows('a', 'data11 DATA11');
    });

    it('lets the running request of A finish', async () => {
      const app = await open();
      await app.click('refresh');
      await app.click('go');
      view.cancel();
      request.open('data2');
      refresh.open('data3');
      await app.shows('layout-data', 'data3');
      expect(requests).toBeLessThanOrEqual(2);
      expect(app.text('active')).toBe('/a');
    });

    it('does not compute the shared loader again', async () => {
      const app = await startB();
      const before = requests;
      view.cancel();
      await finishB(app);
      await app.click('read');
      expect(reads.sync).toBe('/a data1 false undefined');
      expect(requests).toBe(before);
    });
  });
});
