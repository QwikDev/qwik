import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SerializationStrategy } from '@qwik.dev/core/internal';
import {
  abortRouteLoaderNavigation,
  prepareRouteLoaders,
  commitRouteLoaders,
  restoreRouteLoaders,
  clearNavFetchCache,
  fetchRouteLoaderData,
  ensureRouteLoaderSignal,
  getClientRouteLoaders,
  getRouteLoaderResponse,
  isImmutableLoader,
  loadRouteLoader,
  rememberServerRewrite,
  resolveServerRewrite,
  routeLoaderQrl,
  type RouteLoaderState,
  type RouteLoaderCtx,
} from './route-loaders';
import { loadRoute } from './routing';
import { ServerError } from '../../middleware/request-handler/server-error';
import type { LoaderInternal, RouteModule } from './types';

describe('loader serialization defaults', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('defaults to auto without a configured global', () => {
    vi.stubGlobal('__DEFAULT_LOADERS_SERIALIZATION_STRATEGY__', undefined);
    const loader = routeLoaderQrl(createQrl('default-auto')) as LoaderInternal;
    expect(loader.__serializationStrategy).toBe('auto');
  });

  it.each(['always', 'never', 'auto'] as const)('preserves a configured %s default', (strategy) => {
    vi.stubGlobal('__DEFAULT_LOADERS_SERIALIZATION_STRATEGY__', strategy);
    const loader = routeLoaderQrl(createQrl('configured-strategy')) as LoaderInternal;
    expect(loader.__serializationStrategy).toBe(strategy);
  });

  it.each(['always', 'never', 'auto'] as const)(
    'preserves an explicit loader strategy %s',
    (strategy) => {
      vi.stubGlobal('__DEFAULT_LOADERS_SERIALIZATION_STRATEGY__', 'auto');
      const loader = routeLoaderQrl(createQrl('explicit-strategy'), {
        serializationStrategy: strategy,
      }) as LoaderInternal;
      expect(loader.__serializationStrategy).toBe(strategy);
    }
  );
});

describe('route loader execution', () => {
  it('keeps client state per context without modifying the context', () => {
    const ctx: RouteLoaderCtx = { loaderPaths: { shared: '/a/' } };
    const otherCtx: RouteLoaderCtx = { loaderPaths: { shared: '/a/' } };
    const client = getClientRouteLoaders(ctx, 'http://test/a/');

    expect(getClientRouteLoaders(ctx, 'http://test/b/')).toBe(client);
    expect(getClientRouteLoaders(otherCtx, 'http://test/a/')).not.toBe(client);
    expect(client.current.pageUrl).toBe('http://test/a/');
    expect(client.committed).toBe(client.current);
    expect(ctx).toEqual({ loaderPaths: { shared: '/a/' } });
  });

  it('rewrite metadata does not retain the departed layout signal', async () => {
    const parent = createLoader('departed-layout', async () => 'parent');
    const target = createLoader('target-page', async () => 'target');
    const layoutModule = { parent } as unknown as RouteModule;
    const targetModule = { target } as unknown as RouteModule;
    const routes = {
      _L: () => layoutModule,
      _R: ['departed-layout'],
      target: { _I: [() => targetModule], _D: ['target-page'] },
      alias: { _G: 'target' },
    };
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { 'departed-layout': '/' } };
    ensureRouteLoaderSignal(parent, state, ctx);
    vi.spyOn(state['departed-layout'], 'invalidate').mockImplementation(() => {});
    const next = await loadRoute(routes, false, '/alias/');
    prepareRouteLoaders(
      next.$mods$,
      state,
      ctx,
      next.$loaderPaths$,
      new URL('http://test/alias/'),
      new URL('http://test/'),
      1
    );
    commitRouteLoaders(state, ctx, 1);
    expect(Object.keys(state)).toEqual(['target-page']);
  });

  it('refreshes a resumed loader whose module export is still lazy', () => {
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { shared: '/a/' } };
    const shared = createLoader('shared', async () => 'shared');
    const child = createLoader('child', async () => 'child');
    const signal = ensureRouteLoaderSignal(shared, state, ctx);
    const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});

    prepareRouteLoaders(
      [{ child } as unknown as RouteModule],
      state,
      ctx,
      { shared: '/a/', child: '/a/child/' },
      new URL('http://test/a/child/'),
      new URL('http://test/a/'),
      1
    );

    expect(invalidate).toHaveBeenCalledOnce();
    expect(getClientRouteLoaders(ctx).current.requests.get(signal)).toMatchObject({
      active: true,
      pageUrl: 'http://test/a/child/',
    });
    commitRouteLoaders(state, ctx, 1);
    expect(state.shared).toBe(signal);
  });

  it('keeps shared signals and retires departed loaders only on the latest commit', () => {
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { parent: '/a/', shared: '/' } };
    const parent = createLoader('parent', async () => 'parent');
    const shared = createLoader('shared', async () => 'shared');
    const child = createLoader('child', async () => 'child');
    ensureRouteLoaderSignal(parent, state, ctx);
    ensureRouteLoaderSignal(shared, state, ctx);
    const parentSignal = state.parent;
    const sharedSignal = state.shared;
    const sharedInvalidate = vi.spyOn(sharedSignal, 'invalidate').mockImplementation(() => {});
    const parentInvalidate = vi.spyOn(parentSignal, 'invalidate').mockImplementation(() => {});
    prepareRouteLoaders(
      [{ shared, child } as unknown as RouteModule],
      state,
      ctx,
      { shared: '/', child: '/a/child/' },
      new URL('http://test/a/child/'),
      new URL('http://test/a/'),
      1
    );
    expect(parentInvalidate).not.toHaveBeenCalled();
    expect(sharedInvalidate).toHaveBeenCalledOnce();
    expect(state.parent).toBe(parentSignal);
    expect(state.shared).toBe(sharedSignal);
    commitRouteLoaders(state, ctx, 0);
    expect(state.parent).toBe(parentSignal);
    commitRouteLoaders(state, ctx, 1);
    const client = getClientRouteLoaders(ctx);
    expect([...client.current.requests.keys()]).toEqual([sharedSignal, state.child]);
    expect(client.committed).toBe(client.current);
    expect(state.parent).toBeUndefined();
    expect(Object.keys(state).some((key) => key.endsWith('__parent'))).toBe(false);
    expect(ctx.loaderPaths.parent).toBeUndefined();
    prepareRouteLoaders(
      [{ parent, shared } as unknown as RouteModule],
      state,
      ctx,
      { parent: '/a/', shared: '/' },
      new URL('http://test/a/'),
      new URL('http://test/a/child/'),
      2
    );
    expect(state.parent).not.toBe(parentSignal);
    expect(state.shared).toBe(sharedSignal);
  });

  it('restores the committed route and isolates another router', () => {
    const parent = createLoader('parent', async () => 'parent');
    const child = createLoader('child', async () => 'child');
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { parent: '/a/' } };
    const other: RouteLoaderState = {};
    const otherCtx: RouteLoaderCtx = { loaderPaths: { parent: '/a/' } };
    ensureRouteLoaderSignal(parent, state, ctx);
    ensureRouteLoaderSignal(parent, other, otherCtx);
    const signal = state.parent;
    vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
    const otherSignal = other.parent;
    prepareRouteLoaders(
      [{ child } as unknown as RouteModule],
      state,
      ctx,
      { child: '/b/' },
      new URL('http://test/b/'),
      new URL('http://test/a/'),
      1
    );
    restoreRouteLoaders(state, ctx, 1);
    expect(state.parent).toBe(signal);
    expect(state.child).toBeUndefined();
    expect(other.parent).toBe(otherSignal);
    expect(ctx.loaderPaths).toEqual({ parent: '/a/' });
    const client = getClientRouteLoaders(ctx);
    expect([...client.current.requests.keys()]).toEqual([signal]);
    expect(client.committed).toBe(client.current);
  });

  it('refreshes immutable inputs and forces actions once across task retries', () => {
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { immutable: '/a/' } };
    const immutable = routeLoaderQrl(createQrl('immutable'), { cacheControl: 'immutable' });
    ensureRouteLoaderSignal(immutable, state, ctx);
    const invalidate = vi.spyOn(state.immutable, 'invalidate').mockImplementation(() => {});
    const mods = [{ immutable } as unknown as RouteModule];
    const url = new URL('http://test/a/');
    prepareRouteLoaders(mods, state, ctx, { immutable: '/a/' }, url, url, 1);
    expect(invalidate).not.toHaveBeenCalled();
    const next = new URL('http://test/b/');
    prepareRouteLoaders(mods, state, ctx, { immutable: '/b/' }, next, url, 2);
    expect(invalidate).toHaveBeenCalledOnce();
    invalidate.mockClear();
    const key = {};
    prepareRouteLoaders(mods, state, ctx, { immutable: '/b/' }, next, next, 3, null, key);
    prepareRouteLoaders(mods, state, ctx, { immutable: '/b/' }, next, next, 3, null, key);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('keeps search-filtered loaders when only unlisted search params change', () => {
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { filtered: '/a/' } };
    const filtered = routeLoaderQrl(createQrl('filtered'), { search: ['keep'] });
    ensureRouteLoaderSignal(filtered, state, ctx);
    const invalidate = vi.spyOn(state.filtered, 'invalidate').mockImplementation(() => {});
    const mods = [{ filtered } as unknown as RouteModule];
    const first = new URL('http://test/a/?keep=one&noise=first');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, first, first, 1);
    invalidate.mockClear();

    const noise = new URL('http://test/a/?keep=one&noise=second');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, noise, first, 2);
    expect(invalidate).not.toHaveBeenCalled();

    const keep = new URL('http://test/a/?keep=two&noise=second');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, keep, noise, 3);
    expect(invalidate).toHaveBeenCalledOnce();
    invalidate.mockClear();

    const other = new URL('http://test/b/?keep=two&noise=second');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/b/' }, other, keep, 4);
    expect(invalidate).toHaveBeenCalledOnce();
  });

  describe('a search-filtered loader kept across an unlisted search param change', () => {
    const keptAcrossUnlistedChange = () => {
      const state: RouteLoaderState = {};
      const ctx: RouteLoaderCtx = { loaderPaths: { filtered: '/a/' } };
      const filtered = routeLoaderQrl(createQrl('filtered'), { search: ['keep'] });
      const signal = ensureRouteLoaderSignal(filtered, state, ctx);
      const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
      const mods = [{ filtered } as unknown as RouteModule];
      const first = new URL('http://test/a/?keep=one&noise=first');
      const second = new URL('http://test/a/?keep=one&noise=second');
      prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, first, first, 1);
      prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, second, first, 2);
      invalidate.mockClear();
      const prepare = (
        url: URL,
        previous: URL,
        forceIds?: string[],
        key?: object,
        forceReload?: boolean
      ) =>
        prepareRouteLoaders(
          mods,
          state,
          ctx,
          { filtered: '/a/' },
          url,
          previous,
          3,
          forceIds,
          key,
          forceReload
        );
      return { ctx, signal, invalidate, first, second, prepare };
    };

    it('refetches on a reload of the current address: nav() at ?noise=second refetches it', () => {
      const { ctx, signal, invalidate, second, prepare } = keptAcrossUnlistedChange();

      prepare(second, second);

      expect(invalidate).toHaveBeenCalledExactlyOnceWith();
      expect(getClientRouteLoaders(ctx).current.requests.get(signal)).toMatchObject({
        pageUrl: second.href,
      });
    });

    it('refetches after a hash link followed by nav()', () => {
      const { invalidate, second, prepare } = keptAcrossUnlistedChange();
      const withHash = new URL(second.href);
      withHash.hash = '#details';

      // Hash links update the visible URL without preparing loaders.
      prepare(withHash, withHash);

      expect(invalidate).toHaveBeenCalledExactlyOnceWith();
    });

    it('refetches after an action on the page, like the other loaders: an action at ?noise=second refetches it', () => {
      const { invalidate, second, prepare } = keptAcrossUnlistedChange();

      prepare(second, second, [], {});

      expect(invalidate).toHaveBeenCalledExactlyOnceWith();
    });

    it('stays kept when unlisted search params change back: going back to ?noise=first keeps it', () => {
      const { invalidate, first, second, prepare } = keptAcrossUnlistedChange();

      prepare(first, second);

      expect(invalidate).not.toHaveBeenCalled();
    });

    it('refetches on a forced navigation to another address: <Link reload> to ?noise=first refetches it', () => {
      const { invalidate, first, second, prepare } = keptAcrossUnlistedChange();

      prepare(first, second, undefined, undefined, true);

      expect(invalidate).toHaveBeenCalledExactlyOnceWith();
    });
  });

  it('refetches a kept loader whose pending fetch was aborted by an interrupting navigation', () => {
    const state: RouteLoaderState = {};
    const ctx: RouteLoaderCtx = { loaderPaths: { filtered: '/a/' } };
    const filtered = routeLoaderQrl(createQrl('filtered'), { search: ['keep'] });
    ensureRouteLoaderSignal(filtered, state, ctx);
    const signal = state.filtered;
    const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
    vi.spyOn(signal, 'abort').mockImplementation(() => {});
    let isPending = false;
    Object.defineProperty(signal, 'untrackedPending', { get: () => isPending });
    const mods = [{ filtered } as unknown as RouteModule];
    const first = new URL('http://test/a/?keep=one&noise=first');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, first, first, 1);
    invalidate.mockClear();

    abortRouteLoaderNavigation(ctx);
    const settled = new URL('http://test/a/?keep=one&noise=second');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, settled, first, 2);
    expect(invalidate).not.toHaveBeenCalled();

    isPending = true;
    abortRouteLoaderNavigation(ctx);
    const interrupted = new URL('http://test/a/?keep=one&noise=third');
    prepareRouteLoaders(mods, state, ctx, { filtered: '/a/' }, interrupted, settled, 3);
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('keeps only loader signals in the state', () => {
    const state = {} as RouteLoaderState;
    const routeLoaderCtx = { loaderPaths: {} };
    const neverLoader = createLoader('never-loader', async () => undefined);
    const alwaysLoader = createLoader('always-loader', async () => undefined, 'always');

    ensureRouteLoaderSignal(neverLoader, state, routeLoaderCtx);
    ensureRouteLoaderSignal(alwaysLoader, state, routeLoaderCtx);

    expect(Object.keys(state)).toEqual(['never-loader', 'always-loader']);
  });

  it('registers immutable loaders so nav-wide invalidation skips them', () => {
    const state = {} as RouteLoaderState;
    const routeLoaderCtx = { loaderPaths: {} };
    const immutable = routeLoaderQrl(createQrl('immutable-loader'), {
      cacheControl: 'immutable',
    }) as LoaderInternal;
    const normal = routeLoaderQrl(createQrl('normal-loader')) as LoaderInternal;

    ensureRouteLoaderSignal(immutable, state, routeLoaderCtx);
    ensureRouteLoaderSignal(normal, state, routeLoaderCtx);

    expect(isImmutableLoader(immutable.__id)).toBe(true);
    expect(isImmutableLoader(normal.__id)).toBe(false);
  });

  it('memoizes in-flight loader executions on the request', async () => {
    const requestEv: any = {
      sharedMap: new Map(),
      url: new URL('http://localhost/products/'),
    };

    const parentLoader = createLoader('parent', async () => 'parent-value');
    const childLoader = createLoader('child', async (_thisArg, ev) => {
      const value = await ev.resolveValue(parentLoader);
      return `child:${value}`;
    });

    requestEv.resolveValue = (loader: LoaderInternal) => loadRouteLoader(loader, requestEv);

    await expect(
      Promise.all([
        loadRouteLoader(parentLoader, requestEv),
        loadRouteLoader(childLoader, requestEv),
      ])
    ).resolves.toEqual(['parent-value', 'child:parent-value']);
    expect(parentLoader.__qrl.call).toHaveBeenCalledOnce();
  });

  it('stores the cacheControl option', () => {
    const loader = routeLoaderQrl(createQrl('cached-loader'), {
      cacheControl: 'immutable',
    }) as LoaderInternal;

    expect(loader.__cacheControl).toBe('immutable');
  });

  it('rejects blockSSR: false when the experimental flag is not enabled', () => {
    expect(() => routeLoaderQrl(createQrl('bg-loader'), { blockSSR: false })).toThrowError(
      /experimental/
    );
  });
});

describe('fetchRouteLoaderData nav cache', () => {
  it('does not share a strict dev root loader fetch between pages', async () => {
    const previousStrictLoaders = globalThis.__STRICT_LOADERS__;
    globalThis.__STRICT_LOADERS__ = true;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      return new Response(headers['X-Qwik-route-path']);
    });
    vi.stubGlobal('fetch', fetchMock);
    clearNavFetchCache();
    try {
      const a = await fetchRouteLoaderData('root', '/', 'hash', {
        pageUrl: new URL('http://test/a/'),
      });
      const b = await fetchRouteLoaderData('root', '/', 'hash', {
        pageUrl: new URL('http://test/b/'),
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(a).toEqual({ raw: '/a/' });
      expect(b).toEqual({ raw: '/b/' });
    } finally {
      clearNavFetchCache();
      vi.unstubAllGlobals();
      globalThis.__STRICT_LOADERS__ = previousStrictLoaders;
    }
  });
});

describe('resolveServerRewrite', () => {
  const pretty = new URL('http://test/pretty/');
  const routesTo = (pathname: string) => new Response(JSON.stringify({ p: pathname }));

  afterEach(() => {
    clearNavFetchCache();
    vi.unstubAllGlobals();
  });

  it('asks the server once per URL: two calls for /pretty/ send one q-route.json and both get /target/', async () => {
    const fetchMock = vi.fn(async (_url: string) => routesTo('/target/'));
    vi.stubGlobal('fetch', fetchMock);

    const answers = await Promise.all([resolveServerRewrite(pretty), resolveServerRewrite(pretty)]);

    expect(answers).toEqual(['/target/', '/target/']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/pretty/q-route.json');
  });

  it('asks again after the navigation cache is cleared: /pretty/, clearNavFetchCache(), /pretty/ sends two requests', async () => {
    const fetchMock = vi.fn(async (_url: string) => routesTo('/target/'));
    vi.stubGlobal('fetch', fetchMock);

    await resolveServerRewrite(pretty);
    clearNavFetchCache();
    await resolveServerRewrite(pretty);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forgets a lookup whose request failed: fetch rejects for /pretty/, the next call asks again and gets /target/', async () => {
    const fetchMock = vi
      .fn<(url: string) => Promise<Response>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async () => routesTo('/target/'));
    vi.stubGlobal('fetch', fetchMock);

    const failed = await resolveServerRewrite(pretty);
    const retried = await resolveServerRewrite(pretty);

    expect(failed).toBeUndefined();
    expect(retried).toBe('/target/');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forgets a lookup the server did not answer: a 503 for /pretty/, the next call asks again and gets /target/', async () => {
    const fetchMock = vi
      .fn<(url: string) => Promise<Response>>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockImplementation(async () => routesTo('/target/'));
    vi.stubGlobal('fetch', fetchMock);

    const refused = await resolveServerRewrite(pretty);
    const retried = await resolveServerRewrite(pretty);

    expect(refused).toBeUndefined();
    expect(retried).toBe('/target/');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps an answer that names the same URL: /dead/ answered with /dead/ is not asked twice', async () => {
    const fetchMock = vi.fn(async (_url: string) => routesTo('/dead/'));
    vi.stubGlobal('fetch', fetchMock);
    const dead = new URL('http://test/dead/');

    const answers = [await resolveServerRewrite(dead), await resolveServerRewrite(dead)];

    expect(answers).toEqual(['/dead/', '/dead/']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('marks a lookup sent ahead of a navigation: resolveServerRewrite(/pretty/, { isPrefetch: true }) sends Purpose: prefetch, and without the option sends no Purpose header', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => routesTo('/target/'));
    vi.stubGlobal('fetch', fetchMock);
    const sentHeaders = (call: number) => fetchMock.mock.calls[call][1]?.headers;

    await resolveServerRewrite(pretty, { isPrefetch: true });
    clearNavFetchCache();
    await resolveServerRewrite(pretty);

    expect(sentHeaders(0)).toMatchObject({ Purpose: 'prefetch' });
    expect(sentHeaders(1)).not.toHaveProperty('Purpose');
  });

  it('remembers the page a navigation was rewritten to: rememberServerRewrite(/pretty/, /target/) answers /pretty/ with no request', async () => {
    const fetchMock = vi.fn(async (_url: string) => routesTo('/other/'));
    vi.stubGlobal('fetch', fetchMock);

    rememberServerRewrite(pretty, '/target/');

    expect(await resolveServerRewrite(pretty)).toBe('/target/');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('getRouteLoaderResponse envelope', () => {
  const requestEv = {} as any;

  it('keeps a fail() result as the loader value, not an error', async () => {
    const qrl = createQrl('fail-loader', async () => ({ failed: true, msg: 'nope' }));

    const response = await getRouteLoaderResponse(qrl, undefined, requestEv);

    expect(response).toEqual({ d: { failed: true, msg: 'nope' } });
    expect(response.e).toBeUndefined();
  });

  it('routes a thrown ServerError to the error channel', async () => {
    const qrl = createQrl('error-loader', async () => {
      throw new ServerError(500, 'boom');
    });

    const response = await getRouteLoaderResponse(qrl, undefined, requestEv);

    expect(response.d).toBeUndefined();
    expect(response.e).toBeInstanceOf(ServerError);
    expect(response.e?.status).toBe(500);
  });
});

function createLoader(
  id: string,
  fn: (thisArg: unknown, ev: any) => unknown,
  serializationStrategy: SerializationStrategy = 'never'
): LoaderInternal {
  return Object.assign(() => {}, {
    __brand: 'server_loader',
    __id: id,
    __qrl: createQrl(id, fn),
    __validators: undefined,
    __serializationStrategy: serializationStrategy,
    __eTag: undefined,
    __cacheKey: undefined,
    __search: undefined,
  }) as any;
}

function createQrl(id: string, fn: (thisArg: unknown, ev: any) => unknown = async () => undefined) {
  return {
    call: vi.fn(fn),
    getHash: () => id,
    getSymbol: () => id,
  } as any;
}
