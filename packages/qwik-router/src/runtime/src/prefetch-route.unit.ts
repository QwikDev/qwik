import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLoaderName } from '../../middleware/request-handler/request-path';
import { clearRoutePrefetches, fetchRouteData, prefetchLoaderData } from './prefetch-route';
import { fetchRouteLoaderData, prepareRouteLoaders } from './route-loaders';
import { _setRouterConfig } from './router-config';
import type { LoadedRoute, LoaderInternal } from './types';

const manifestHash = 'test-manifest';

const createLoader = (id: string, cacheControl?: LoaderInternal['__cacheControl']) => {
  const loader = () => null;
  loader.__brand = 'server_loader' as const;
  loader.__id = id;
  loader.__blockSSR = true;
  loader.__qrl = { getHash: () => id };
  loader.__cacheControl = cacheControl;
  return loader as unknown as LoaderInternal;
};

const createLoadedRoute = (loaders: LoaderInternal[], path = '/next/') =>
  ({
    $routeName$: 'next/',
    $mods$: [Object.fromEntries(loaders.map((loader) => [`use_${loader.__id}`, loader]))],
    $loaders$: loaders.map((loader) => loader.__id),
    $loaderPaths$: Object.fromEntries(loaders.map((loader) => [loader.__qrl.getHash(), path])),
  }) as unknown as LoadedRoute;

afterEach(() => {
  clearRoutePrefetches();
  vi.unstubAllGlobals();
});

describe('fetchRouteData', () => {
  const fetchRouteCheck = (url: URL, signal?: AbortSignal) =>
    fetchRouteData(url, manifestHash, signal).check;
  const url = new URL('https://site.test/orders/');

  const paths = ['/about', '/docs/*'];
  it.each([
    [paths, '/app/about/?x=1#top', true],
    [paths, '/app/docs', true],
    [paths, '/app/docs/a/b', true],
    [paths, '/app/docs2/', false],
    [paths, '/app/about/team/', false],
    [paths, '/alt/docs/', false],
    [['/*'], '/app/', true],
    [['/*'], '/alt/docs/', false],
    [[], '/app/docs/', false],
  ] as const)(
    'skippableServerChecks %j skips %s under /app/ = %s',
    async (rules, path, skipped) => {
      _setRouterConfig({ routes: {}, basePathname: '/app/' });
      vi.stubGlobal('__QWIK_ROUTER_SKIPPABLE_SERVER_CHECKS__', rules);
      const fetch = vi.fn(async () => Response.json({}));
      vi.stubGlobal('fetch', fetch);
      await fetchRouteCheck(new URL(path, url));
      expect(fetch).toHaveBeenCalledTimes(skipped ? 0 : 1);
    }
  );

  it('shares the pending check with only the first click', async () => {
    const fetch = vi.fn(async () => Response.json({ p: '/orders/' }));
    vi.stubGlobal('fetch', fetch);
    const hover = fetchRouteCheck(url);
    const click = fetchRouteCheck(url, new AbortController().signal);
    expect(fetch).toHaveBeenCalledTimes(1);
    const nextClick = fetchRouteCheck(url, new AbortController().signal);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await Promise.all([hover, click, nextClick])).toEqual(Array(3).fill({ p: '/orders/' }));
  });

  it('stops waiting for an aborted click without cancelling the hover', async () => {
    const fetch = vi.fn(async () => Response.json({ p: '/orders/' }));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const hover = fetchRouteCheck(url);
    const click = fetchRouteCheck(url, controller.signal);
    controller.abort();
    expect(await click).toEqual({ e: controller.signal.reason });
    expect(await hover).toEqual({ p: '/orders/' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([new TypeError('offline'), new DOMException('cancelled', 'AbortError')])(
    'reports $name while reading the route check body',
    async (error) => {
      const body = new ReadableStream({ start: (controller) => controller.error(error) });
      vi.stubGlobal('fetch', async () => new Response(body));
      expect(await fetchRouteCheck(url, new AbortController().signal)).toEqual({ e: error });
    }
  );

  it.each(['success', 'failure'])('asks again when a hover ends in %s', async (outcome) => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ p: '/orders/' }));
    const error = new Error('offline');
    const failed = outcome === 'failure';
    if (failed) {
      fetch.mockRejectedValueOnce(error);
    } else {
      fetch.mockResolvedValueOnce(Response.json({ r: '/login/' }));
    }
    vi.stubGlobal('fetch', fetch);
    expect(await fetchRouteCheck(url)).toEqual(failed ? { e: error } : { r: '/login/' });
    expect(await fetchRouteCheck(url, new AbortController().signal)).toEqual({ p: '/orders/' });
  });

  it("asks the URL's own origin: a path of //evil.test/ on https://site.test is asked at https://site.test//evil.test/q-route.json", async () => {
    const fetch = vi.fn(async (_url: string) => new Response('{"p":"/"}'));
    vi.stubGlobal('fetch', fetch);
    await fetchRouteCheck(new URL('https://site.test//evil.test/?a=1'));

    expect(fetch.mock.calls[0][0]).toBe('https://site.test//evil.test/q-route.json?a=1');
  });
});

describe('prefetchLoaderData', () => {
  const requests: string[] = [];

  beforeEach(() => {
    requests.length = 0;
    _setRouterConfig({ routes: {}, cacheModules: false, basePathname: '/' });
    vi.stubGlobal('fetch', async (url: string) => {
      requests.push(url);
      return new Response('{}');
    });
  });

  const current = new URL('http://localhost/');
  const next = new URL('/next/', current);
  const loader = createLoader('orders');
  const route = createLoadedRoute([loader]);
  const hover = () => prefetchLoaderData(route, next, manifestHash)?.get(loader);
  const click = () => prefetchLoaderData(route, next, manifestHash, current);
  const prepare = (page: LoadedRoute, data: ReturnType<typeof click>, signal: AbortSignal) =>
    prepareRouteLoaders(
      page.$mods$,
      { current: { url: current, loaders: new Map(), loaderPaths: {} }, loaderSignals: new Map() },
      { loaderPaths: {}, manifestHash },
      page.$loaderPaths$,
      next,
      false,
      signal,
      data
    );

  it('still shares the loader between hover and click when all route checks are skipped', async () => {
    vi.stubGlobal('__QWIK_ROUTER_SKIPPABLE_SERVER_CHECKS__', ['/*']);
    vi.stubGlobal('location', current);
    const pending = fetchRouteData(next, manifestHash).load(route)?.get(loader);
    const clicked = fetchRouteData(next, manifestHash, new AbortController().signal);
    expect(clicked.load(route, next, current)?.get(loader)).toBe(pending);
    expect(await pending).toMatchObject({ raw: '{}' });
    expect(requests).toEqual([`/next/${getLoaderName('orders', manifestHash)}`]);
  });

  it('checks again while sharing a loader still pending after the hover check', async () => {
    let finish!: (response: Response) => void;
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ p: '/next/' }))
      .mockReturnValueOnce(new Promise<Response>((resolve) => (finish = resolve)))
      .mockResolvedValueOnce(Response.json({ r: '/login/' }));
    vi.stubGlobal('fetch', fetch);
    const { check } = fetchRouteData(next, manifestHash);
    const pending = hover();
    await check;
    const clicked = fetchRouteData(next, manifestHash, new AbortController().signal);
    const data = clicked.load(route, next, current);
    finish(new Response('{}'));
    expect(await clicked.check).toEqual({ r: '/login/' });
    expect(data?.get(loader)).toBe(pending);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('shares a pending hover with a click, even when route code loads later', async () => {
    const pending = hover();
    const clicked = fetchRouteData(next, manifestHash, new AbortController().signal);
    await pending;
    const loaded = clicked.load(route, next, current);
    expect(await loaded?.get(loader)).toMatchObject({ raw: '{}' });
    expect(requests).toEqual([
      `/next/${getLoaderName('orders', manifestHash)}`,
      'http://localhost/next/q-route.json',
    ]);
  });

  it('skips a late hover when the click already requested the loader', async () => {
    vi.stubGlobal('location', current);
    const hovered = fetchRouteData(next, manifestHash);
    const clicked = fetchRouteData(next, manifestHash, new AbortController().signal);
    vi.stubGlobal('location', next);
    const data = clicked.load(route, next, current);
    hovered.load(route);
    expect(await data?.get(loader)).toMatchObject({ raw: '{}' });
    expect(requests).toEqual([
      'http://localhost/next/q-route.json',
      `/next/${getLoaderName('orders', manifestHash)}`,
    ]);
  });

  it.each(['success', 'failure'])(
    'fetches again on click after a hover ends in %s',
    async (outcome) => {
      const fetch = vi.fn().mockResolvedValue(new Response('fresh'));
      vi.stubGlobal('fetch', fetch);

      if (outcome === 'failure') {
        fetch.mockRejectedValueOnce(new Error('offline'));
        await expect(hover()).rejects.toThrow('offline');
      } else {
        fetch.mockResolvedValueOnce(new Response('old'));
        await expect(hover()).resolves.toMatchObject({ raw: 'old' });
      }
      expect(await click()?.get(loader)).toMatchObject({ raw: 'fresh' });
    }
  );

  it('keeps the newer hover when a request detached by an action finishes', async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => (finish = resolve));
    const fetch = vi.fn().mockResolvedValueOnce(new Response('old')).mockReturnValueOnce(pending);
    vi.stubGlobal('fetch', fetch);
    const before = hover();
    clearRoutePrefetches();
    const after = hover();
    await before;

    const result = click()?.get(loader);
    finish(new Response('fresh'));
    expect(await result).toMatchObject({ raw: 'fresh' });
    await after;
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('aborts the loader fetch started by a click without a hover', async () => {
    const controller = new AbortController();
    const aborted = vi.fn();
    vi.stubGlobal('fetch', (url: string, { signal }: RequestInit) => {
      if (url !== `/next/${getLoaderName('orders', manifestHash)}`) {
        return Promise.resolve(Response.json({ p: '/next/' }));
      }
      return new Promise<Response>((_, reject) => {
        signal?.addEventListener('abort', () => {
          aborted();
          reject(signal.reason);
        });
      });
    });

    const clicked = fetchRouteData(next, manifestHash, controller.signal);
    const pending = clicked.load(route, next, current)?.get(loader);
    controller.abort();
    expect(aborted).toHaveBeenCalledOnce();
    await expect(pending).rejects.toBe(controller.signal.reason);
  });

  it('lets the click stop waiting without aborting the hover', async () => {
    const controller = new AbortController();
    const pending = hover();
    const plan = prepare(route, click(), controller.signal);
    controller.abort();
    await expect(plan.blocking).rejects.toBe(controller.signal.reason);
    expect(await pending).toMatchObject({ raw: '{}' });
    expect(requests).toHaveLength(1);
  });

  it('refreshes a loader independently of a pending hover', async () => {
    const pending = hover();
    await fetchRouteLoaderData(loader.__id, '/next/', manifestHash, {
      pageUrl: next,
      signal: new AbortController().signal,
    });
    await pending;
    expect(requests).toHaveLength(2);
  });

  it.each([false, true])(
    'keeps root loader requests separate across pages (strict: %s)',
    async (strict) => {
      vi.stubGlobal('__STRICT_LOADERS__', strict);
      const header = strict ? 'X-Qwik-route-path' : 'X-Qwik-fullpath';
      const fetch = vi.fn(
        async (_url: string, init: RequestInit) =>
          new Response(new Headers(init.headers).get(header))
      );
      vi.stubGlobal('fetch', fetch);
      const root = createLoadedRoute([loader], '/');
      const a = prefetchLoaderData(root, new URL('/a/', current), manifestHash)?.get(loader);
      const b = prefetchLoaderData(root, new URL('/b/', current), manifestHash)?.get(loader);
      expect(await a).toMatchObject({ raw: '/a/' });
      expect(await b).toMatchObject({ raw: '/b/' });
    }
  );

  it('stops speculating after a streamed loader sends no-store but still fetches it on click', async () => {
    const streamed = Object.assign(createLoader('streamed'), { __blockSSR: false });
    const page = createLoadedRoute([streamed]);
    const fetch = vi.fn(
      async () => new Response('data', { headers: { 'Cache-Control': 'private, no-store' } })
    );
    vi.stubGlobal('fetch', fetch);
    await prefetchLoaderData(page, next, manifestHash)?.get(streamed);
    prefetchLoaderData(page, next, manifestHash);
    expect(fetch).toHaveBeenCalledTimes(1);

    const data = prefetchLoaderData(page, next, manifestHash, current);
    const plan = prepare(page, data, new AbortController().signal);
    expect(plan.blocking).toBeUndefined();
    expect(await data?.get(streamed)).toMatchObject({ raw: 'data' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(['/next/', '/app/next/'])(
    'includes the app base path once when prefetching %s',
    (path) => {
      _setRouterConfig({ routes: {}, cacheModules: false, basePathname: '/app/' });
      const route = createLoadedRoute([createLoader('product')], path);

      prefetchLoaderData(route, new URL('http://localhost/app/next/'), manifestHash);

      expect(requests).toEqual([`/app/next/${getLoaderName('product', manifestHash)}`]);
    }
  );

  it('fetches every loader of the route', () => {
    prefetchLoaderData(
      createLoadedRoute([createLoader('a'), createLoader('b')]),
      new URL('http://localhost/next/'),
      manifestHash
    );

    expect(requests).toHaveLength(2);
  });

  it('skips immutable loaders so they download lazily on first read', () => {
    prefetchLoaderData(
      createLoadedRoute([createLoader('a'), createLoader('static', 'immutable')]),
      new URL('http://localhost/next/'),
      manifestHash
    );

    expect(requests).toEqual([`/next/${getLoaderName('a', manifestHash)}`]);
  });

  it('skips loaders without a fetch path', () => {
    const loadedRoute = createLoadedRoute([createLoader('a'), createLoader('pathless')]);
    (loadedRoute.$loaderPaths$ as Record<string, string | undefined>).pathless = undefined;

    prefetchLoaderData(loadedRoute, new URL('http://localhost/next/'), manifestHash);

    expect(requests).toEqual([`/next/${getLoaderName('a', manifestHash)}`]);
  });

  it("sends the request of the loader's signal: a loader with the id product and search ['keep'], on /next/?keep=one&noise=x, is asked as product with ?keep=one", () => {
    const product = Object.assign(createLoader('product'), {
      __qrl: { getHash: () => 'productHash' },
      __search: ['keep'],
    });
    const loadedRoute = createLoadedRoute([product]);

    prefetchLoaderData(
      loadedRoute,
      new URL('http://localhost/next/?keep=one&noise=x'),
      manifestHash
    );

    expect(requests).toEqual([`/next/${getLoaderName('product', manifestHash)}?keep=one`]);
  });

  it("skips a loader the navigation keeps: from /next/?keep=one&noise=first to ?noise=second, a loader with search ['keep'] is not asked", () => {
    const kept = Object.assign(createLoader('kept'), { __search: ['keep'] });

    prefetchLoaderData(
      createLoadedRoute([kept]),
      new URL('http://localhost/next/?keep=one&noise=second'),
      manifestHash,
      new URL('http://localhost/next/?keep=one&noise=first')
    );

    expect(requests).toEqual([]);
  });
});
