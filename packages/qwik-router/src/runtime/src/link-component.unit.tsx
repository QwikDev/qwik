import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  $,
  Slot,
  component$,
  useContextProvider,
  useSignal,
  useStore,
  type RenderRoot,
} from '@qwik.dev/core';
import { createDOM, trigger } from '@qwik.dev/core/testing';
import { DocumentHeadContext, RouteLocationContext, RouteNavigateContext } from './contexts';
import { createDocumentHead } from './head';
import { Link, type PrefetchStrategy } from './link-component';

const { prefetchRouteMock, preloadRouteBundlesMock, getClientNavPathMock, gotoMock } = vi.hoisted(
  () => ({
    prefetchRouteMock: vi.fn(),
    preloadRouteBundlesMock: vi.fn(),
    getClientNavPathMock: vi.fn(),
    gotoMock: vi.fn(() => Promise.resolve()),
  })
);
// A resumed QRL runs in its own module graph, so it reaches the mock through the global.
type GotoGlobal = { linkTestGoto: () => Promise<void> };
(globalThis as unknown as GotoGlobal).linkTestGoto = gotoMock;

vi.mock('./prefetch-route', () => ({
  prefetchRoute: prefetchRouteMock,
}));

vi.mock('./client-navigate', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  preloadRouteBundles: preloadRouteBundlesMock,
}));

const page = () => Promise.resolve({});
vi.mock('./router-config', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  findRouterConfig: () => ({
    routes: {
      test: { _I: page },
      product: { _W: { _P: 'id', _I: page } },
      docs: { _L: Object.assign(() => Promise.resolve({}), { _K: 'DocsLayout' }), _I: page },
    },
  }),
}));

vi.mock('./utils.ts', async (importOriginal) => {
  const mod = (await importOriginal()) as any;
  return {
    ...mod,
    getClientNavPath: getClientNavPathMock.mockReturnValue('http://localhost/test'),
  };
});

const debug = false; //true;
Error.stackTraceLimit = 100;
const renderCleanups: Array<() => void> = [];

afterEach(() => {
  for (const cleanup of renderCleanups.splice(0)) {
    cleanup();
  }
});

type LinkPrefetchProps = {
  prefetch?: boolean | 'js';
  prefetchBundles?: PrefetchStrategy;
  prefetchData?: PrefetchStrategy;
};

const RouterProvider = component$(() => {
  useContextProvider(DocumentHeadContext, useStore(createDocumentHead, { deep: false }));
  useContextProvider(
    RouteLocationContext,
    useStore(
      {
        url: new URL('http://localhost/'),
        params: {},
        isNavigating: false,
        prevUrl: undefined,
      },
      { deep: false }
    )
  );
  useContextProvider(
    RouteNavigateContext,
    $(() => (globalThis as unknown as GotoGlobal).linkTestGoto())
  );
  return <Slot />;
});

const PointerRoot = component$(() => (
  <RouterProvider>
    <Link
      href="/test"
      prefetch={false}
      onPointerEnter$={() => (globalThis as any).__mainPointerEvents.push('pointerenter')}
      onMouseOver$={() => (globalThis as any).__mainPointerEvents.push('mouseover')}
    >
      Test Link
    </Link>
  </RouterProvider>
));

const Root = component$((props: LinkPrefetchProps) => {
  return (
    <RouterProvider>
      <Link
        href="/test"
        prefetch={props.prefetch}
        prefetchBundles={props.prefetchBundles}
        prefetchData={props.prefetchData}
      >
        Test Link
      </Link>
    </RouterProvider>
  );
});

const DeprecatedRoot = component$(() => {
  return (
    <RouterProvider>
      <Link href="/test" prefetch={false} prefetchBundles="visible" prefetchData="visible">
        Test Link
      </Link>
    </RouterProvider>
  );
});

const ClickRoot = component$(() => {
  return (
    <RouterProvider>
      <Link href="/test">Test Link</Link>
    </RouterProvider>
  );
});

const ReactiveRoot = component$(() => {
  const active = useSignal(false);
  return (
    <RouterProvider>
      <button id="toggle-active" onClick$={() => (active.value = !active.value)}>
        Toggle
      </button>
      <Link
        href="/test"
        class={{ active: active.value }}
        title={active.value ? 'active' : 'inactive'}
      >
        Test Link
      </Link>
    </RouterProvider>
  );
});

const renderRoot = async <Props,>(root: RenderRoot<Props>, props?: Props) => {
  const harness = await createDOM();
  renderCleanups.push(harness.cleanup);
  return harness.render(root, { debug, props });
};

const renderLink = async (props: LinkPrefetchProps = {}) => {
  const result = await renderRoot(Root, props);
  const { document } = result;
  const anchor = document.querySelector('a');
  expect(anchor).not.toBeNull();
  return { document, anchor: anchor! };
};

const expectPrefetchRouteCall = (
  callIndex: number,
  pathname: string,
  ...expectedArgs: unknown[]
) => {
  const [url, ...args] = prefetchRouteMock.mock.calls[callIndex];
  expect(url).toBeInstanceOf(URL);
  expect((url as URL).pathname).toBe(pathname);
  expect(args).toEqual(expectedArgs);
};

describe('link component', () => {
  beforeEach(() => {
    getClientNavPathMock.mockClear();
    getClientNavPathMock.mockReturnValue('http://localhost/test');
    prefetchRouteMock.mockClear();
    preloadRouteBundlesMock.mockClear();
    gotoMock.mockReset();
  });

  it('updates forwarded class and title without remounting the link', async () => {
    const { document } = await renderRoot(ReactiveRoot);
    const anchor = document.querySelector('a')!;
    const toggle = document.querySelector('#toggle-active')!;
    expect(anchor.className).toBe('');
    expect(anchor.getAttribute('title')).toBe('inactive');
    expect(anchor.getAttribute('href')).toBe('http://localhost/test');

    await trigger(document.body, toggle, 'click');
    expect(document.querySelector('a')).toBe(anchor);
    expect(anchor.className).toBe('active');
    expect(anchor.getAttribute('title')).toBe('active');

    await trigger(document.body, toggle, 'click');
    expect(anchor.className).toBe('');
    expect(anchor.getAttribute('title')).toBe('inactive');
  });

  it('prefetches bundles by default and prefetches route data on intent by default', async () => {
    const { document, anchor } = await renderLink();

    expect(anchor?.getAttribute('href')).toBe('http://localhost/test');
    expect(anchor?.getAttribute('data-q-prefetch')).toBe('b');
    expect(prefetchRouteMock).not.toHaveBeenCalled();

    await trigger(document.body, anchor, 'pointerenter');

    expect(prefetchRouteMock).toHaveBeenCalledTimes(2);
    expectPrefetchRouteCall(0, '/test', true, 0.8, 'dev', false);
    expectPrefetchRouteCall(1, '/test', false, 0.9);
  });

  it('hints the bundles of a link that prefetches when visible again on intent', async () => {
    const { document, anchor } = await renderLink({
      prefetchBundles: 'visible',
      prefetchData: 'off',
    });
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor, 'pointerdown');
    await trigger(document.body, anchor, 'keydown', { key: 'Enter' });
    expect(prefetchRouteMock).not.toHaveBeenCalled();

    await trigger(document.body, anchor, 'pointerenter');
    await trigger(document.body, anchor, 'focus');

    expect(prefetchRouteMock).toHaveBeenCalledTimes(2);
    expectPrefetchRouteCall(0, '/test', false, 0.9);
    expectPrefetchRouteCall(1, '/test', false, 0.9);
  });

  it('renders the route name of the link target on every client-side link', async () => {
    getClientNavPathMock.mockReturnValue('/product/hoodie-01/');
    const dynamic = await renderLink();
    expect(dynamic.anchor.getAttribute('data-q-route')).toBe('/product/[id]');

    const withoutPrefetch = await renderLink({ prefetchBundles: 'off' });
    expect(withoutPrefetch.anchor.getAttribute('data-q-route')).toBe('/product/[id]');

    getClientNavPathMock.mockReturnValue('/missing/');
    const unmatched = await renderLink();
    expect(unmatched.anchor.hasAttribute('data-q-route')).toBe(false);
  });

  it('renders the layouts the link target needs and this page lacks', async () => {
    getClientNavPathMock.mockReturnValue('/docs/');
    const underAnotherLayout = await renderLink();
    expect(underAnotherLayout.anchor.getAttribute('data-q-layouts')).toBe('DocsLayout');

    getClientNavPathMock.mockReturnValue('/product/hoodie-01/');
    const underTheSameLayouts = await renderLink();
    expect(underTheSameLayouts.anchor.hasAttribute('data-q-layouts')).toBe(false);
  });

  it('renders a link whose href has a malformed escape, without a route name', async () => {
    getClientNavPathMock.mockReturnValue('/product/100%');
    const { anchor } = await renderLink({ prefetchBundles: 'off' });
    expect(anchor.getAttribute('href')).toBe('/product/100%');
    expect(anchor.hasAttribute('data-q-route')).toBe(false);
  });

  it('prefetches route data on intent', async () => {
    const { document, anchor } = await renderLink({
      prefetchBundles: 'off',
      prefetchData: 'intent',
    });
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor, 'pointerdown');
    await trigger(document.body, anchor, 'keydown', { key: 'Enter' });
    expect(prefetchRouteMock).not.toHaveBeenCalled();

    await trigger(document.body, anchor, 'pointerenter');
    await trigger(document.body, anchor, 'focus');

    expect(prefetchRouteMock).toHaveBeenCalledTimes(2);
    expectPrefetchRouteCall(0, '/test', true, 0.8, 'dev', false);
    expectPrefetchRouteCall(1, '/test', true, 0.8, 'dev', false);
  });

  it('prefetches route data on commit', async () => {
    const { document, anchor } = await renderLink({
      prefetchBundles: 'off',
      prefetchData: 'commit',
    });
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor, 'pointerenter');
    await trigger(document.body, anchor, 'focus');
    await trigger(document.body, anchor, 'keydown', { key: 'Space' });
    expect(prefetchRouteMock).not.toHaveBeenCalled();

    const expectTriggerAwaitsPrefetch = async (
      expectedCalls: number,
      type: string,
      payload?: Record<string, unknown>
    ) => {
      let resolvePrefetch!: () => void;
      prefetchRouteMock.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolvePrefetch = resolve;
        })
      );
      let didPrefetchSettle = false;
      const pendingPrefetch = trigger(document.body, anchor, type, payload).then(() => {
        didPrefetchSettle = true;
      });
      await vi.waitFor(() => expect(prefetchRouteMock).toHaveBeenCalledTimes(expectedCalls));
      expect(didPrefetchSettle).toBe(false);
      resolvePrefetch();
      await pendingPrefetch;
    };

    await expectTriggerAwaitsPrefetch(1, 'pointerdown');
    await expectTriggerAwaitsPrefetch(2, 'keydown', { key: 'Enter' });

    expect(prefetchRouteMock).toHaveBeenCalledTimes(2);
    expectPrefetchRouteCall(0, '/test', true, 0.8, 'dev', false);
    expectPrefetchRouteCall(1, '/test', true, 0.8, 'dev', false);
  });

  it('prefetches route data when visible strategy is enabled', async () => {
    const { anchor } = await renderLink({
      prefetchBundles: 'off',
      prefetchData: 'visible',
    });

    expect(anchor.getAttribute('data-q-prefetch')).toBe('d');
    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('prefetches bundles when visible strategy is enabled', async () => {
    const { anchor } = await renderLink({
      prefetchBundles: 'visible',
      prefetchData: 'off',
    });

    expect(anchor.getAttribute('data-q-prefetch')).toBe('b');
    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('prefetches bundles on intent', async () => {
    const { document, anchor } = await renderLink({
      prefetchBundles: 'intent',
      prefetchData: 'off',
    });
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor, 'pointerenter');
    await trigger(document.body, anchor, 'focus');

    expect(prefetchRouteMock).toHaveBeenCalledTimes(2);
    expectPrefetchRouteCall(0, '/test', false, 0.9);
    expectPrefetchRouteCall(1, '/test', false, 0.9);
  });

  it('prefetches bundles on commit', async () => {
    const { document, anchor } = await renderLink({
      prefetchBundles: 'commit',
      prefetchData: 'off',
    });
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor, 'pointerdown');
    await trigger(document.body, anchor, 'keydown', { key: 'Enter' });

    expect(prefetchRouteMock).toHaveBeenCalledTimes(2);
    expectPrefetchRouteCall(0, '/test', false, 0.9);
    expectPrefetchRouteCall(1, '/test', false, 0.9);
  });

  it('prefetches bundles and route data when visible strategy is enabled for both', async () => {
    const { anchor } = await renderLink({
      prefetchBundles: 'visible',
      prefetchData: 'visible',
    });

    expect(anchor.getAttribute('data-q-prefetch')).toBe('bd');
    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('prefetches bundles when deprecated prefetch is js', async () => {
    const { anchor } = await renderLink({ prefetch: 'js' });

    expect(anchor.getAttribute('data-q-prefetch')).toBe('b');
    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('prefetches bundles and route data when deprecated prefetch is true', async () => {
    const { anchor } = await renderLink({ prefetch: true });

    expect(anchor.getAttribute('data-q-prefetch')).toBe('bd');
    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('does not prefetch route data when data prefetching is off', async () => {
    const { document, anchor } = await renderLink({
      prefetchBundles: 'off',
      prefetchData: 'off',
    });
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor, 'pointerenter');
    await trigger(document.body, anchor, 'focus');
    await trigger(document.body, anchor, 'pointerdown');
    await trigger(document.body, anchor, 'keydown', { key: 'Enter' });

    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('does not prefetch route data or bundles when deprecated prefetch is false', async () => {
    const result = await renderRoot(DeprecatedRoot);
    const { document } = result;
    const anchor = document.querySelector('a');

    expect(anchor?.hasAttribute('data-q-prefetch')).toBe(false);
    expect(prefetchRouteMock).not.toHaveBeenCalled();
  });

  it('hints the target route at the highest priority on click, before the router config loads', async () => {
    const { document } = await renderRoot(ClickRoot);
    const anchor = document.querySelector('a');
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor!, 'click');

    expect(preloadRouteBundlesMock).toHaveBeenCalledTimes(1);
    expect(preloadRouteBundlesMock).toHaveBeenCalledWith('/test', 1);
    expect(prefetchRouteMock).toHaveBeenCalledTimes(1);
    expectPrefetchRouteCall(0, '/test', false, 1);
    // The click navigates a few ticks later; wait so it cannot land in the next test.
    await vi.waitFor(() => expect(gotoMock).toHaveBeenCalledTimes(1));
  });

  it('resolves the route on click when the link has no route name', async () => {
    getClientNavPathMock.mockReturnValue('http://localhost/missing/');
    const { document } = await renderRoot(ClickRoot);
    const anchor = document.querySelector('a');
    prefetchRouteMock.mockClear();

    await trigger(document.body, anchor!, 'click');

    expect(prefetchRouteMock).toHaveBeenCalledTimes(1);
    expectPrefetchRouteCall(0, '/missing/', false, 1);
    expect(preloadRouteBundlesMock).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(gotoMock).toHaveBeenCalledTimes(1));
  });

  describe('navigating state', () => {
    const clickLink = async () => {
      const { document } = await renderRoot(ClickRoot);
      const anchor = document.querySelector('a')!;
      await trigger(document.body, anchor, 'click');
      return anchor;
    };

    it('marks the link with data-navigating until navigation resolves', async () => {
      let resolveNavigation!: () => void;
      gotoMock.mockReturnValue(new Promise<void>((resolve) => (resolveNavigation = resolve)));

      const anchor = await clickLink();

      expect(anchor.hasAttribute('aria-pressed')).toBe(false);
      expect(anchor.hasAttribute('data-navigating')).toBe(true);

      resolveNavigation();

      // A resumed handler loads `nav` lazily, so it settles after a few ticks.
      await vi.waitFor(() => expect(anchor.hasAttribute('data-navigating')).toBe(false));
      expect(gotoMock).toHaveBeenCalledTimes(1);
    });

    it('clears data-navigating when navigation rejects, still reporting the error', async () => {
      const offline = new Error('offline');
      let rejectNavigation!: (error: Error) => void;
      gotoMock.mockReturnValue(new Promise<void>((_, reject) => (rejectNavigation = reject)));
      const vitestListeners = process.listeners('unhandledRejection');
      const onUnhandledRejection = vi.fn();
      process.removeAllListeners('unhandledRejection');
      process.on('unhandledRejection', onUnhandledRejection);

      try {
        const anchor = await clickLink();

        expect(anchor.hasAttribute('data-navigating')).toBe(true);

        rejectNavigation(offline);

        await vi.waitFor(() => {
          expect(anchor.hasAttribute('data-navigating')).toBe(false);
          expect(onUnhandledRejection).toHaveBeenCalledWith(offline, expect.any(Promise));
        });
      } finally {
        process.removeAllListeners('unhandledRejection');
        vitestListeners.forEach((listener) => process.on('unhandledRejection', listener));
      }
    });
  });
});

describe('main pointer events', () => {
  it('calls onPointerEnter$ on pointerenter, not onMouseOver$', async () => {
    (globalThis as any).__mainPointerEvents = [];
    const { document } = await renderRoot(PointerRoot);
    const anchor = document.querySelector('a')!;

    await trigger(document.body, anchor, 'pointerenter');
    expect((globalThis as any).__mainPointerEvents).toEqual(['pointerenter']);
    await trigger(document.body, anchor, 'mouseover');
    expect((globalThis as any).__mainPointerEvents).toEqual(['pointerenter', 'mouseover']);

    delete (globalThis as any).__mainPointerEvents;
  });
});
