import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComputed$, noSerialize } from '@qwik.dev/core';
import {
  _openView,
  _retryOnPromise,
  type _AsyncSignalImpl,
  type _ComputedSignalInternal,
  type SerializationStrategy,
} from '@qwik.dev/core/internal';
import { _serialize } from '@qwik.dev/core/internal/serializer';
import {
  commitPageLoaders,
  finalizePageLoaders,
  InvalidLoaderResponse,
  prepareRouteLoaders,
  refreshPageLoaders,
  resumeLoaderPage,
  setLoaderSignalValue,
  ensureRouteLoaderSignal,
  fetchRouteLoaderData,
  getRouteLoaderResponse,
  isImmutableLoader,
  loadRouteLoader,
  routeLoaderQrl,
  type RouteLoaderState,
  type ClientRouteLoaderCtx,
  type LoaderPage,
  type LoaderRouter,
  type LoaderResponse,
} from './route-loaders';
import { loadRoute } from './routing';
import { resolveHead } from './head';
import { ServerError } from '../../middleware/request-handler/server-error';
import type { ContentModule, LoaderInternal, RouteLocation, RouteModule } from './types';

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
  const setup = (url: string, ...loaders: LoaderInternal[]) => {
    const current = new URL(url, 'http://test');
    const loaderPaths = Object.fromEntries(
      loaders.map((loader) => [loader.__id, current.pathname])
    );
    const router: LoaderRouter = {
      current: { url: current, loaders: new Map(), loaderPaths },
      loaderSignals: new Map(),
    };
    const ctx: ClientRouteLoaderCtx = { loaderPaths, router: noSerialize(router) };
    for (const loader of loaders) {
      ensureRouteLoaderSignal(loader, router.loaderSignals, ctx);
    }
    const prepare = (destination: string, next = loaders, forceReload = false) =>
      prepareRouteLoaders(
        next.map((loader) => ({ loader }) as unknown as RouteModule),
        router,
        ctx,
        undefined,
        new URL(destination, router.current.url),
        forceReload
      );
    const commit = (plan: ReturnType<typeof prepareRouteLoaders>) => {
      router.current = plan.page;
      commitPageLoaders(router, ctx, plan.page);
      finalizePageLoaders(router, ctx);
    };
    return { router, ctx, prepare, commit, loaderSignals: router.loaderSignals };
  };

  it.each([undefined, { id: 7 }])(
    'keeps the shared loader signal and its value (%j) when a prepared navigation is cancelled',
    async (value) => {
      const shared = routeLoaderQrl(createQrl('shared'));
      const { router, ctx, loaderSignals } = setup('/7/', shared);
      const signal = loaderSignals.get('shared')!;
      setLoaderSignalValue(signal, value);
      await signal.promise();
      const invalidate = vi.spyOn(signal, 'invalidate');
      const controller = new AbortController();
      const original = Promise.resolve({ d: value });
      router.current.loaders.set('shared', original);
      const plan = prepareRouteLoaders(
        [{ shared } as unknown as RouteModule],
        router,
        ctx,
        undefined,
        new URL('http://test/8/'),
        false,
        controller.signal,
        new Map([[shared, Promise.resolve({ raw: await _serialize({ d: { id: 8 } }) })]])
      );
      await plan.blocking;
      expect(plan.page.loaders.get('shared')).toBeInstanceOf(Promise);
      await expect(plan.page.loaders.get('shared')).resolves.toMatchObject({ d: { id: 8 } });
      expect(router.current.loaders.get('shared')).toBe(original);
      expect(signal.value).toBe(value);
      controller.abort();

      expect(loaderSignals.get('shared')).toBe(signal);
      expect(signal.value).toBe(value);
      expect(invalidate).not.toHaveBeenCalled();
      expect(router.current.loaders.get('shared')).toBe(original);
      expect(ctx.loaderPaths.shared).toBe('/7/');
    }
  );

  it.each([
    { outcome: 'shows', id: 8 },
    { outcome: 'is cancelled', id: 7 },
  ])(
    'keeps the shared loader of the visible page until the next page $outcome',
    async ({ outcome, id }) => {
      const shared = routeLoaderQrl(createQrl('shared'));
      const { router, ctx, loaderSignals } = setup('/7/', shared);
      const signal = createComputed$(async ({ info }) => {
        const update = info as { request: Promise<LoaderResponse> } | undefined;
        return update ? (await update.request).d : { id: 7 };
      });
      loaderSignals.set('shared', signal);
      await signal.promise();
      const plan = prepareRouteLoaders(
        [{ shared } as unknown as RouteModule],
        router,
        ctx,
        undefined,
        new URL('http://test/8/'),
        false,
        new AbortController().signal,
        new Map([[shared, Promise.resolve({ raw: await _serialize({ d: { id: 8 } }) })]])
      );
      await plan.blocking;
      const view = _openView({} as any, () => (router.next = undefined));
      router.next = { page: plan.page, closed: new Promise(() => {}) };
      const updates = commitPageLoaders(router, ctx, plan.page, view);
      expect(updates?.get('shared')?.view).toBe(view);
      await view.run(() => signal.promise());
      expect(view.run(() => signal.value)).toEqual({ id: 8 });
      expect(signal.value).toEqual({ id: 7 });

      outcome === 'shows' ? view.show() : view.cancel();
      expect(loaderSignals.get('shared')).toBe(signal);
      expect(signal.value).toEqual({ id });
    }
  );

  const readTitle = (page: LoaderPage, signals: RouteLoaderState, modules: ContentModule[]) =>
    resolveHead(
      undefined,
      signals,
      { url: page.url } as RouteLocation,
      modules,
      'en',
      undefined,
      page
    ).title;

  it('resolves the destination title from new and shared loaders before changing the current page', async () => {
    const shared = routeLoaderQrl(createQrl('shared'));
    const child = routeLoaderQrl(createQrl('child'));
    const { router, ctx, loaderSignals } = setup('/7/', shared);
    const current = loaderSignals.get('shared')!;
    setLoaderSignalValue(current, 'old');
    await current.promise();
    const url = new URL('http://test/8/');
    const modules: ContentModule[] = [
      {
        shared,
        child,
        head: ({ resolveValue }) => ({
          title: resolveValue(shared) + ' ' + resolveValue(child),
        }),
      } as ContentModule,
    ];
    const plan = prepareRouteLoaders(
      modules,
      router,
      ctx,
      undefined,
      url,
      false,
      new AbortController().signal,
      new Map([
        [shared, Promise.resolve({ raw: await _serialize({ d: 'new' }) })],
        [child, Promise.resolve({ raw: await _serialize({ d: 8 }) })],
      ])
    );
    await plan.blocking;
    expect(readTitle(plan.page, loaderSignals, modules)).toBe('new 8');
    expect(current.value).toBe('old');
    expect(loaderSignals.has('child')).toBe(false);
    expect(router.current.url.pathname).toBe('/7/');
  });

  it('loads a lazy result once when the destination title needs it', async () => {
    const details = createLoader('details', async () => 'Details');
    details.__cacheControl = 'immutable';
    details.__blocking = false;
    const { router, ctx, loaderSignals } = setup('/7/');
    const url = new URL('http://test/8/');
    const modules: ContentModule[] = [
      { details, head: ({ resolveValue }) => ({ title: resolveValue(details) }) } as ContentModule,
    ];
    const raw = await _serialize({ d: 'Details' });
    const fetch = vi.fn(async () => new Response(raw));
    vi.stubGlobal('fetch', fetch);
    try {
      const { blocking, page } = prepareRouteLoaders(
        modules,
        router,
        ctx,
        undefined,
        url,
        false,
        new AbortController().signal
      );
      expect(blocking).toBeUndefined();
      expect(fetch).not.toHaveBeenCalled();
      const read = () => readTitle(page, loaderSignals, modules);
      expect(await _retryOnPromise(read)).toBe('Details');
      expect(read()).toBe('Details');
      expect(fetch).toHaveBeenCalledOnce();
      expect(loaderSignals.has('details')).toBe(false);
      await expect(page.loaders.get('details')).resolves.toMatchObject({ d: 'Details' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses the same shared loader signal across consecutive pages and publishes each prepared request once', async () => {
    const shared = routeLoaderQrl(createQrl('shared'));
    const { router, ctx, commit, loaderSignals } = setup('/7/', shared);
    const signal = loaderSignals.get('shared')!;
    const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
    for (const id of [8, 9]) {
      const plan = prepareRouteLoaders(
        [{ shared } as unknown as RouteModule],
        router,
        ctx,
        undefined,
        new URL(`http://test/${id}/`),
        false,
        new AbortController().signal,
        new Map([[shared, Promise.resolve({ raw: await _serialize({ d: id }) })]])
      );
      await plan.blocking;
      const request = plan.page.loaders.get('shared');
      await expect(request).resolves.toMatchObject({ d: id });
      expect(invalidate).not.toHaveBeenCalled();
      commit(plan);
      expect(loaderSignals.get('shared')).toBe(signal);
      expect(router.current.loaders.get('shared')).toBe(request);
      expect(invalidate).toHaveBeenCalledExactlyOnceWith({ request, page: plan.page });
      invalidate.mockClear();
      expect(ctx.loaderPaths.shared).toBe(`/${id}/`);
    }
  });

  it('keeps a loader discovered during rendering on the destination page', () => {
    const { router, ctx, loaderSignals, commit } = setup('/');
    const plan = prepareRouteLoaders(
      [],
      router,
      ctx,
      { lazy: '/next/' },
      new URL('http://test/next/')
    );
    const lazy = routeLoaderQrl(createQrl('lazy'));
    const signal = ensureRouteLoaderSignal(lazy, loaderSignals, ctx);
    commit(plan);
    expect(loaderSignals.get('lazy')).toBe(signal);
    expect(ctx.loaderPaths.lazy).toBe('/next/');
  });

  it.each([
    { query: '?details', refresh: false },
    { query: '?sort=new', refresh: true },
  ])(
    'reuses the pending list request only for unchanged inputs when opening $query',
    ({ query, refresh }) => {
      const list = routeLoaderQrl(createQrl('list'), { search: ['sort'] });
      const { prepare, commit, loaderSignals } = setup('/');
      const first = prepare('/list/', [list]);
      expect(loaderSignals.has('list')).toBe(false);
      commit(first);
      const signal = loaderSignals.get('list')!;
      const request = Promise.resolve({ d: 'old' });
      first.page.loaders.set('list', request);
      const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
      const next = prepare('/list/' + query, [list]);
      expect(invalidate).not.toHaveBeenCalled();
      commit(next);
      expect(loaderSignals.get('list')).toBe(signal);
      if (refresh) {
        expect(next.page.loaders.get('list')).not.toBe(request);
        expect(invalidate).toHaveBeenCalledOnce();
      } else {
        expect(next.page.loaders.get('list')).toBe(request);
        expect(invalidate).not.toHaveBeenCalled();
      }
    }
  );

  it('prepares a shared background loader without a prefetch, leaving the current page alone', async () => {
    const list = createLoader('list', async () => 'old');
    list.__blocking = false;
    const { router, ctx } = setup('/7/', list);
    const raw = await _serialize({ d: 'new' });
    const fetch = vi.fn(async () => new Response(raw));
    vi.stubGlobal('fetch', fetch);
    try {
      const plan = prepareRouteLoaders(
        [{ list } as unknown as RouteModule],
        router,
        ctx,
        undefined,
        new URL('http://test/8/'),
        false,
        new AbortController().signal
      );
      expect(plan.blocking).toBeUndefined();
      await expect(plan.page.loaders.get('list')).resolves.toMatchObject({ d: 'new' });
      expect(router.current.loaders.size).toBe(0);
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retains a resumed loader with a custom id when a child is discarded', () => {
    const loader = routeLoaderQrl(createQrl('hash'), { id: 'custom' });
    const { router, ctx, loaderSignals, prepare } = setup('/7/', loader);
    const original = loaderSignals.get('custom');
    ctx.loaderPaths = { hash: '/' };
    router.current = resumeLoaderPage(ctx, router.current.url);
    const plan = prepare('/8/');
    expect(plan.page.loaderPaths.custom).toBe('/8/');
    expect(loaderSignals.get('custom')).toBe(original);
    expect(ctx.loaderPaths).toEqual({ hash: '/' });
  });

  it('publishes loader ids without leaking QRL hashes', () => {
    const loader = routeLoaderQrl(createQrl('hash'), { id: 'custom' });
    const { router, ctx, commit, loaderSignals } = setup('/7/');
    commit(
      prepareRouteLoaders(
        [{ loader } as unknown as RouteModule],
        router,
        ctx,
        { hash: '/' },
        new URL('http://test/8/')
      )
    );
    expect(ctx.loaderPaths).toEqual({ custom: '/' });
    const invalidate = vi
      .spyOn(loaderSignals.get('custom')!, 'invalidate')
      .mockImplementation(() => {});
    refreshPageLoaders(router, ['custom']);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('does not read a lazy loader when switching pages', () => {
    const lazy = createLoader('lazy', async () => 'lazy');
    lazy.__blocking = false;
    const { prepare, commit, loaderSignals } = setup('/7/', lazy);
    const signal = loaderSignals.get('lazy') as _ComputedSignalInternal<unknown>;
    const read = vi.spyOn(signal, 'untrackedValue', 'get').mockReturnValue(undefined);
    vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
    commit(prepare('?next'));
    expect(read).not.toHaveBeenCalled();
  });

  it.each([undefined, { sort: 'old' }])(
    'keeps %j readable until a background refresh answers',
    (value) => {
      const list = createLoader('list', async () => value, 'always');
      list.__blocking = false;
      const { loaderSignals, prepare } = setup('/list/?sort=old', list);
      const current = loaderSignals.get('list') as _ComputedSignalInternal<unknown>;
      current.value = value;
      const read = vi.spyOn(current, 'untrackedValue', 'get');
      const plan = prepare('?sort=new');
      expect(plan.page.url.search).toBe('?sort=new');
      expect(read).not.toHaveBeenCalled();
      expect(loaderSignals.get('list')).toBe(current);
      expect(current.value).toBe(value);
    }
  );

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
    const { router, ctx, commit, loaderSignals } = setup('/', parent);
    const next = await loadRoute(routes, false, '/alias/');
    commit(
      prepareRouteLoaders(
        next.$mods$,
        router,
        ctx,
        next.$loaderPaths$,
        new URL('http://test/alias/')
      )
    );
    expect([...loaderSignals.keys()]).toEqual(['target-page']);
  });

  it('binds a resumed layout loader to the new page when its export is read lazily', () => {
    const shared = createLoader('shared', async () => 'shared');
    const child = createLoader('child', async () => 'child');
    const { router, ctx, loaderSignals, commit } = setup('/a/', shared);
    commit(
      prepareRouteLoaders(
        [{ child } as unknown as RouteModule],
        router,
        ctx,
        { shared: '/a/', child: '/a/child/' },
        new URL('http://test/a/child/')
      )
    );
    const current = ensureRouteLoaderSignal(shared, loaderSignals, ctx);
    const invalidate = vi.spyOn(current, 'invalidate').mockImplementation(() => {});
    vi.spyOn(loaderSignals.get('child')!, 'invalidate').mockImplementation(() => {});
    refreshPageLoaders(router);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(true);
    expect(ctx.loaderPaths.shared).toBe('/a/');
    expect(router.current.url.pathname).toBe('/a/child/');
  });

  it('retains the outgoing signal for its last render without using it for the next title', () => {
    const list = routeLoaderQrl(createQrl('list'), { cacheControl: 'immutable' });
    const { router, ctx, loaderSignals, prepare, commit } = setup('/list/', list);
    const signal = loaderSignals.get('list')!;
    signal.value = 'old';
    const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
    // A rewrite can change the page without changing its URL.
    const { page } = prepare('/list/', []);
    const modules: ContentModule[] = [
      { head: ({ resolveValue }) => ({ title: resolveValue(list) ?? 'Home' }) } as ContentModule,
    ];
    expect(readTitle(page, loaderSignals, modules)).toBe('Home');
    router.current = page;
    commitPageLoaders(router, ctx, page);
    expect(loaderSignals.get('list')).toBe(signal);
    router.pending = {
      phase: 'settling',
      prepared: Promise.resolve(),
      target: { controller: new AbortController() },
    };
    refreshPageLoaders(router);
    expect(invalidate).not.toHaveBeenCalled();
    // Returning before Home has rendered must refresh the old signal.
    commit(prepare('/list/', [list]));
    expect(loaderSignals.get('list')).toBe(signal);
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('retires departed loaders only after the resulting page has rendered', () => {
    const parent = createLoader('parent', async () => 'parent');
    const shared = createLoader('shared', async () => 'shared');
    const child = createLoader('child', async () => 'child');
    const { ctx, loaderSignals, prepare, commit } = setup('/a/', parent, shared);
    const parentSignal = loaderSignals.get('parent')!;
    const sharedSignal = loaderSignals.get('shared')!;
    const invalidate = vi.spyOn(sharedSignal, 'invalidate').mockImplementation(() => {});
    const dispose = vi.spyOn(parentSignal as _AsyncSignalImpl<unknown>, '$dispose');
    const plan = prepare('/a/child/', [shared, child]);
    expect(invalidate).not.toHaveBeenCalled();
    expect(loaderSignals.has('child')).toBe(false);
    expect(dispose).not.toHaveBeenCalled();
    expect(loaderSignals.get('parent')).toBe(parentSignal);
    commit(plan);
    expect(dispose).toHaveBeenCalledOnce();
    expect(loaderSignals.get('child')).toBeDefined();
    expect(invalidate).toHaveBeenCalledOnce();
    expect(plan.page.loaderUpdates).toBeUndefined();
    expect(loaderSignals.get('shared')).toBe(sharedSignal);
    expect(loaderSignals.has('parent')).toBe(false);
    expect(ctx.loaderPaths.parent).toBeUndefined();
    commit(prepare('/a/', [parent, shared]));
    expect(loaderSignals.get('parent')).not.toBe(parentSignal);
    expect(loaderSignals.get('shared')).toBe(sharedSignal);
  });

  it('keeps preparations local to their router without creating signals for discarded pages', () => {
    const parent = createLoader('parent', async () => 'parent');
    const child = createLoader('child', async () => 'child');
    const { loaderSignals, ctx, prepare } = setup('/a/', parent);
    const other = setup('/a/', parent);
    const original = loaderSignals.get('parent')!;
    const invalidate = vi.spyOn(original, 'invalidate');
    const dispose = vi.spyOn(original as _AsyncSignalImpl<unknown>, '$dispose');
    const plan = prepare('/b/', [child]);
    expect(plan.page.loaderPaths).toEqual({ child: '/b/' });
    expect(dispose).not.toHaveBeenCalled();
    expect(loaderSignals.has('child')).toBe(false);
    expect(loaderSignals.get('parent')).toBe(original);
    expect(invalidate).not.toHaveBeenCalled();
    expect(other.loaderSignals.get('parent')).not.toBe(original);
    expect(ctx.loaderPaths).toEqual({ parent: '/a/' });
  });

  it('refreshes an immutable loader when its path changes or an action forces a refresh', () => {
    const immutable = routeLoaderQrl(createQrl('immutable'), { cacheControl: 'immutable' });
    const { loaderSignals, router, prepare, commit } = setup('/a/', immutable);
    const original = loaderSignals.get('immutable')!;
    const invalidate = vi.spyOn(original, 'invalidate').mockImplementation(() => {});
    commit(prepare('/a/'));
    expect(invalidate).not.toHaveBeenCalled();
    commit(prepare('/b/'));
    expect(loaderSignals.get('immutable')).toBe(original);
    expect(invalidate).toHaveBeenCalledOnce();
    invalidate.mockClear();
    refreshPageLoaders(router);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(true);
  });

  describe('a search-filtered loader kept across an unlisted search param change', () => {
    const first = '?keep=one&noise=first';
    const second = '?keep=one&noise=second';
    const keptAcrossUnlistedChange = () => {
      const filtered = routeLoaderQrl(createQrl('filtered'), { search: ['keep'] });
      const { loaderSignals, router, prepare, commit } = setup('/a/' + first, filtered);
      const signal = loaderSignals.get('filtered')!;
      const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
      commit(prepare(second));
      expect(loaderSignals.get('filtered')).toBe(signal);
      expect(invalidate).not.toHaveBeenCalled();
      return {
        router,
        invalidate,
        go: (url: string, force = false) => commit(prepare(url, undefined, force)),
      };
    };
    it.each([
      { change: 'the current address', url: second },
      { change: 'a hash link followed by nav()', url: second + '#details' },
      { change: 'a listed search parameter', url: '?keep=two&noise=second' },
      { change: 'a path change', url: '/b/' + second },
      { change: 'a forced navigation to another address', url: first, force: true },
    ])('refetches on $change', ({ url, force }) => {
      const { go, invalidate } = keptAcrossUnlistedChange();
      go(url, force);
      expect(invalidate).toHaveBeenCalledOnce();
    });
    it('refetches after an action on the page', () => {
      const { router, invalidate } = keptAcrossUnlistedChange();
      refreshPageLoaders(router, []);
      expect(invalidate).toHaveBeenCalledExactlyOnceWith();
    });
    it('stays kept when unlisted search params change back', () => {
      const { go, invalidate } = keptAcrossUnlistedChange();
      go(first);
      expect(invalidate).not.toHaveBeenCalled();
    });
  });

  const pageRedirectBeforeLayout = async (response: Response) => {
    const layout = routeLoaderQrl(createQrl('layout'));
    const page = routeLoaderQrl(createQrl('page'));
    let resolveLayout!: (response: Response) => void;
    const layoutResponse = new Promise<Response>((resolve) => (resolveLayout = resolve));
    const fetch = vi.fn((url: string) =>
      url.includes('q-loader-layout.')
        ? layoutResponse
        : Promise.resolve(Response.redirect('http://test/page/'))
    );
    vi.stubGlobal('fetch', fetch);
    try {
      const plan = prepareRouteLoaders(
        [{ layout }, { page }] as unknown as RouteModule[],
        setup('/').router,
        { loaderPaths: {} },
        undefined,
        new URL('http://test/next/'),
        false,
        new AbortController().signal
      );
      expect(fetch).toHaveBeenCalledTimes(2);
      resolveLayout(response);
      return await plan.blocking;
    } finally {
      vi.unstubAllGlobals();
    }
  };

  it('uses the layout redirect even when the page loader answers first', async () => {
    const result = await pageRedirectBeforeLayout(Response.redirect('http://test/layout/'));
    expect(result).toEqual({ r: 'http://test/layout/' });
  });

  it('uses the layout error even when the page loader redirects first', async () => {
    const body = await _serialize({ e: new ServerError(403, 'Denied') });
    const result = await pageRedirectBeforeLayout(new Response(body));
    expect(result).toMatchObject({ e: { message: 'Denied' } });
  });

  it('preserves a network error while reading the blocking loader body', async () => {
    const error = new TypeError('Connection lost');
    const body = new ReadableStream({ start: (controller) => controller.error(error) });
    await expect(pageRedirectBeforeLayout(new Response(body))).rejects.toBe(error);
  });

  it.each([
    { r: true },
    { r: ' ' },
    { d: 1, r: '/login/' },
    { d: 1, e: new Error() },
    { e: new Error(), r: '/login/' },
  ])('rejects a malformed loader response %j', async (data) => {
    const response = new Response(await _serialize(data));
    await expect(pageRedirectBeforeLayout(response)).rejects.toBeInstanceOf(InvalidLoaderResponse);
  });

  it('rejects loader data marked as a redirect', async () => {
    const response = new Response(await _serialize({ d: 1 }), {
      headers: { 'X-Qwik-Redirect': '1' },
    });
    await expect(pageRedirectBeforeLayout(response)).rejects.toBeInstanceOf(InvalidLoaderResponse);
  });

  it.each([{ d: undefined }, { d: { failed: true } }, { d: 1, meta: true }])(
    'keeps the page redirect when the layout returns %j',
    async (data) => {
      const result = await pageRedirectBeforeLayout(new Response(await _serialize(data)));
      expect(result).toEqual({ r: 'http://test/page/' });
    }
  );

  it.each([
    { delay: false, replacement: { d: 'ok' }, destination: 'http://test/page/' },
    { delay: true, replacement: { d: 'ok' }, destination: 'http://test/page/' },
    { delay: true, replacement: { r: '/login/' }, destination: '/login/' },
  ])(
    'uses the latest retained layout response before the page redirects (delayed refresh: $delay, redirect: $destination)',
    async ({ delay, replacement, destination }) => {
      const layout = routeLoaderQrl(createQrl('layout'), { search: [] });
      const page = routeLoaderQrl(createQrl('page'));
      const { router, ctx } = setup('/a/', layout);
      router.current.loaders.set('layout', Promise.resolve({ e: new ServerError(403, 'Denied') }));
      let finish!: (response: Response) => void;
      vi.stubGlobal(
        'fetch',
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          })
      );
      try {
        const plan = prepareRouteLoaders(
          [{ layout }, { page }] as unknown as RouteModule[],
          router,
          ctx,
          undefined,
          new URL('?details', router.current.url),
          false,
          new AbortController().signal
        );
        if (delay) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        const refreshed = Promise.resolve(replacement);
        router.current.loaders.set('layout', refreshed);
        finish(Response.redirect('http://test/page/'));
        expect(await plan.blocking).toEqual({ r: destination });
        expect(plan.page.loaders.get('layout')).toBe(refreshed);
      } finally {
        vi.unstubAllGlobals();
      }
    }
  );

  it.each([true, false])(
    'ignores a failed refresh only if the retained loader was refreshed again (replaced: %s)',
    async (replaced) => {
      const order = routeLoaderQrl(createQrl('order'), { search: [] });
      const { router, ctx } = setup('/order/7/', order);
      const error = new DOMException('Refresh cancelled', 'AbortError');
      router.current.loaders.set('order', Promise.reject(error));
      const plan = prepareRouteLoaders(
        [{ order } as unknown as RouteModule],
        router,
        ctx,
        undefined,
        new URL('?view=details', router.current.url),
        false,
        new AbortController().signal
      );
      if (replaced) {
        const latest = Promise.resolve({ d: 7 });
        router.current.loaders.set('order', latest);
        await expect(plan.blocking).resolves.toBeUndefined();
        expect(plan.page.loaders.get('order')).toBe(latest);
      } else {
        await expect(plan.blocking).rejects.toBe(error);
      }
    }
  );

  const outcomes = [undefined, { r: '/login/' }, { e: new ServerError(403, 'Denied') }];
  it.each(outcomes)('keeps the filtered loader (response %j)', async (response) => {
    const filtered = routeLoaderQrl(createQrl('filtered'), { search: ['keep'] });
    const { router, ctx, loaderSignals, commit } = setup('/a/?keep=one&noise=first', filtered);
    const signal = loaderSignals.get('filtered')!;
    const invalidate = vi.spyOn(signal, 'invalidate').mockImplementation(() => {});
    const abort = vi.spyOn(signal, 'abort');
    let resolve!: (response: LoaderResponse) => void;
    const request = new Promise<LoaderResponse>((r) => (resolve = r));
    router.current.loaders.set('filtered', request);
    const plan = prepareRouteLoaders(
      [{ filtered } as unknown as RouteModule],
      router,
      ctx,
      { filtered: '/a/' },
      new URL('?keep=one&noise=second', router.current.url),
      false,
      new AbortController().signal
    );
    expect(plan.page.loaders.get('filtered')).toBe(request);
    resolve(response ?? { d: 'ok' });
    expect(await plan.blocking).toEqual(response);
    if (!response) {
      commit(plan);
    }
    expect(abort).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('keeps only loader signals in loaderSignals', () => {
    const state: RouteLoaderState = new Map();
    const routeLoaderCtx = { loaderPaths: {} };
    const neverLoader = createLoader('never-loader', async () => undefined);
    const alwaysLoader = createLoader('always-loader', async () => undefined, 'always');

    ensureRouteLoaderSignal(neverLoader, state, routeLoaderCtx);
    ensureRouteLoaderSignal(alwaysLoader, state, routeLoaderCtx);

    expect([...state.keys()]).toEqual(['never-loader', 'always-loader']);
  });

  it('registers immutable loaders so nav-wide invalidation skips them', () => {
    const state: RouteLoaderState = new Map();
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

  it('rejects `blocking: false` when the streamedLoaders flag is off', () => {
    expect(() => routeLoaderQrl(createQrl('streamed-loader'), { blocking: false })).toThrowError(
      /experimental: \["streamedLoaders"\]/
    );
  });

  it('a loader blocks by default when the streamedLoaders flag is off', () => {
    const loader = routeLoaderQrl(createQrl('default-loader')) as LoaderInternal;

    expect(loader.__blocking).toBe(true);
  });

  it('accepts `blocking: true` when the streamedLoaders flag is off', () => {
    const loader = routeLoaderQrl(createQrl('blocking-loader'), {
      blocking: true,
    }) as LoaderInternal;

    expect(loader.__blocking).toBe(true);
  });
});

describe('fetchRouteLoaderData URL', () => {
  it('stays on the page origin for a path that starts with //: //evil.com/ fetches /evil.com/', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await fetchRouteLoaderData('abc', '//evil.com/', 'h1');
      expect(fetchMock.mock.calls[0][0]).toBe('/evil.com/q-loader-abc.h1.json');
    } finally {
      vi.unstubAllGlobals();
    }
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
