import { describe, expect, it, vi } from 'vitest';
import { FULLPATH_HEADER, ROUTE_PATH_HEADER } from '../../../runtime/src/route-loaders';
import { createCacheControl } from '../cache-control';
import { getLoaderName, IsQLoader, QLoaderId } from '../request-path';
import { RedirectMessage } from '../redirect-handler';
import { ServerError } from '../server-error';
import type { CacheControl, RequestEvent } from '../types';
import { loaderHandler } from './loader-handler';

describe('loaderHandler', () => {
  function createRequestEv() {
    const headers = new Headers();
    return {
      sharedMap: new Map<string, unknown>([
        [IsQLoader, true],
        [QLoaderId, 'loader-id'],
      ]),
      headers,
      request: new Request(`http://localhost/products/${getLoaderName('loader-id', 'manifest')}`),
      url: new URL('http://localhost/products/?q=shoes&page=2&ignored=true'),
      params: { id: '123' },
      headersSent: false,
      exited: false,
      cacheControl: vi.fn((value: CacheControl) => {
        headers.set('Cache-Control', createCacheControl(value));
      }),
      json: vi.fn(),
      send: vi.fn(),
      status: vi.fn(() => 200),
      redirect: vi.fn((_status: number, url: string) => {
        headers.set('Location', url);
        return new RedirectMessage();
      }),
    };
  }

  it('defaults to private, no-cache Cache-Control and varies on full path and dev route path', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __eTag: undefined,
      __cacheKey: undefined,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.headers.get('Cache-Control')).toBe('no-cache, private');
    expect(requestEv.headers.get('Vary')).toBe(`${FULLPATH_HEADER}, ${ROUTE_PATH_HEADER}`);
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('sends the configured cacheControl value', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __cacheControl: 'immutable',
      __eTag: undefined,
      __cacheKey: undefined,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.cacheControl).toHaveBeenCalledWith('immutable');
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('keeps explicit numeric cacheControl available for shared caching', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: { call: vi.fn(async () => 'public-value') },
      __cacheControl: 60,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.headers.get('Cache-Control')).toBe('max-age=60, s-maxage=60');
  });

  it('sets private cache control on an early 304 response', async () => {
    const requestEv = createRequestEv();
    requestEv.request = new Request(requestEv.request.url, {
      headers: { 'If-None-Match': '"v1"' },
    });
    const loader = {
      __id: 'loader-id',
      __qrl: { call: vi.fn(async () => 'private-value') },
      __eTag: 'v1',
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.headers.get('Cache-Control')).toBe('no-cache, private');
    expect(requestEv.send).toHaveBeenCalledWith(304, '');
    expect(loader.__qrl.call).not.toHaveBeenCalled();
  });

  it('resolves function-form cacheControl with the loader request event', async () => {
    const requestEv = createRequestEv();
    const cacheControl = vi.fn((ev: any) => ({ maxAge: ev.url.searchParams.has('q') ? 60 : 0 }));
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __cacheControl: cacheControl,
      __eTag: undefined,
      __cacheKey: undefined,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(cacheControl).toHaveBeenCalledTimes(1);
    expect(requestEv.cacheControl).toHaveBeenCalledWith({ maxAge: 60 });
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('skips the Cache-Control header when function-form cacheControl returns null', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __cacheControl: () => null,
      __eTag: undefined,
      __cacheKey: undefined,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.cacheControl).not.toHaveBeenCalled();
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('lets a Cache-Control header set by the loader win over the option', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => {
          requestEv.headers.set('Cache-Control', 'max-age=123');
          return 'loader-value';
        }),
      },
      __validators: undefined,
      __cacheControl: 'no-cache',
      __eTag: undefined,
      __cacheKey: undefined,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.cacheControl).not.toHaveBeenCalled();
    expect(requestEv.headers.get('Cache-Control')).toBe('max-age=123');
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('passes normalized unquoted eTags to cacheKey callbacks and quotes only response headers', async () => {
    const requestEv = createRequestEv();
    const cacheKey = vi.fn((_ev: any, _eTag: string) => `loader-cache-${Date.now()}`);
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __eTag: '  W/"a b\tc"  ',
      __cacheKey: cacheKey,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    const cacheKeyEv = cacheKey.mock.calls[0][0];
    expect(cacheKeyEv.url.href).toBe(requestEv.url.href);
    expect(cacheKey).toHaveBeenCalledWith(cacheKeyEv, 'abc');
    expect(requestEv.headers.get('ETag')).toBe('"abc"');
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('passes filtered request URL to cacheKey callbacks', async () => {
    const requestEv = createRequestEv();
    const cacheKey = vi.fn((ev) => `key:${ev.url.search}`);
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __eTag: undefined,
      __cacheKey: cacheKey,
      __search: ['page', 'q'],
    };

    await loaderHandler([loader as any])(requestEv as any);

    const cacheKeyEv = cacheKey.mock.calls[0][0];
    expect(cacheKeyEv).not.toBe(requestEv);
    expect(cacheKeyEv.url.search).toBe('?page=2&q=shoes');
    expect(cacheKeyEv.request.url).toBe('http://localhost/products/?page=2&q=shoes');
    expect(cacheKey).toHaveBeenCalledWith(cacheKeyEv, '');
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('runs loader functions with the filtered request URL', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async (_thisArg, ev) => ({
          requestUrl: ev.request.url,
          originalUrl: ev.originalUrl.href,
          params: ev.params,
          search: ev.url.search,
          q: ev.query.get('q'),
          ignored: ev.query.has('ignored'),
        })),
      },
      __validators: undefined,
      __eTag: undefined,
      __cacheKey: undefined,
      __search: ['q'],
    };

    await loaderHandler([loader as any])(requestEv as any);

    const loaderEv = loader.__qrl.call.mock.calls[0][1];
    expect(loaderEv.url.search).toBe('?q=shoes');
    expect(loaderEv.request.url).toBe('http://localhost/products/?q=shoes');
    expect(loaderEv.originalUrl.href).toBe('http://localhost/products/?q=shoes');
    expect(loaderEv.params).toEqual({ id: '123' });
    expect(loaderEv.query.get('q')).toBe('shoes');
    expect(loaderEv.query.has('ignored')).toBe(false);
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  // Production route modules are namespaces with alphabetically sorted exports.
  it.each(['guard first', 'guard last'])(
    'runs blocking loaders before the requested q-loader (%s)',
    async (order) => {
      const requestEv = createRequestEv();
      const guardLoader = {
        __id: 'guard-loader',
        __qrl: {
          call: vi.fn(async (_thisArg, ev) => ev.redirect(302, '/login')),
          getHash: vi.fn(() => 'guard-loader'),
        },
        __validators: undefined,
        __eTag: undefined,
        __cacheKey: undefined,
        __search: undefined,
        __blocking: true,
      };
      const secretLoader = {
        __id: 'loader-id',
        __qrl: {
          call: vi.fn(async () => 'secret'),
          getHash: vi.fn(() => 'loader-id'),
        },
        __validators: undefined,
        __eTag: undefined,
        __cacheKey: undefined,
        __search: undefined,
        __blocking: true,
      };

      await expect(
        loaderHandler(
          (order === 'guard first'
            ? [guardLoader, secretLoader]
            : [secretLoader, guardLoader]) as any
        )(requestEv as any)
      ).rejects.toBeInstanceOf(RedirectMessage);

      expect(guardLoader.__qrl.call).toHaveBeenCalledTimes(1);
      expect(secretLoader.__qrl.call).not.toHaveBeenCalled();
      expect(requestEv.headers.get('Location')).toBe('/login');
      expect(requestEv.send).not.toHaveBeenCalled();
    }
  );

  describe('guards across route modules', () => {
    const makeLoader = (id: string, call: () => unknown) =>
      Object.assign(() => {}, {
        __brand: 'server_loader',
        __id: id,
        __qrl: { call: vi.fn(call), getHash: vi.fn(() => id) },
        __validators: undefined,
        __eTag: undefined,
        __cacheKey: undefined,
        __search: undefined,
        __blocking: true,
      });

    it("does not run the page's loaders for a layout's loader request", async () => {
      const requestEv = createRequestEv();
      const layoutLoader = makeLoader('loader-id', () => 'layout-data');
      const layoutSibling = makeLoader('layout-sibling', () => 'sibling');
      const pageLoader = makeLoader('page-loader', () => {
        throw new Error('page loader should not run');
      });
      await loaderHandler(
        [layoutLoader, layoutSibling, pageLoader] as any,
        undefined,
        0,
        [2, 3]
      )(requestEv as any);

      expect(pageLoader.__qrl.call).not.toHaveBeenCalled();
      // loaders of the target's own module still guard it
      expect(layoutSibling.__qrl.call).toHaveBeenCalledTimes(1);
      expect(layoutLoader.__qrl.call).toHaveBeenCalledTimes(1);
      expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
    });

    it('runs the guards of the deepest layout exporting the requested loader, not the page', async () => {
      const requestEv = createRequestEv();
      const target = makeLoader('loader-id', () => 'data');
      const nestedGuard = makeLoader('nested-guard', () => 'guard');
      const pageGuard = makeLoader('page-guard', () => 'page');
      await loaderHandler(
        [target, target, nestedGuard, pageGuard] as any,
        undefined,
        0,
        [1, 3, 4]
      )(requestEv as any);

      expect(nestedGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(pageGuard.__qrl.call).not.toHaveBeenCalled();
      expect(target.__qrl.call).toHaveBeenCalledTimes(1);
    });

    it("does not run the page's loaders when the page also has the layout's loader, as dev preloads it", async () => {
      const requestEv = createRequestEv();
      const target = makeLoader('loader-id', () => 'data');
      const layoutGuard = makeLoader('layout-guard', () => 'guard');
      const pageGuard = makeLoader('page-guard', () => 'page');
      await loaderHandler(
        [target, layoutGuard, pageGuard, target] as any,
        undefined,
        0,
        [2, 4]
      )(requestEv as any);

      expect(layoutGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(pageGuard.__qrl.call).not.toHaveBeenCalled();
      expect(target.__qrl.call).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['no layout', [2]],
      ['a layout without loaders', [0, 2]],
    ])("runs the page's guards for a page loader request with %s", async (_, ends) => {
      const requestEv = createRequestEv();
      const target = makeLoader('loader-id', () => 'data');
      const pageGuard = makeLoader('page-guard', () => 'page');
      await loaderHandler([target, pageGuard] as any, undefined, 0, ends)(requestEv as any);

      expect(pageGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(target.__qrl.call).toHaveBeenCalledTimes(1);
    });

    it('does not return the data when a guard of the nested layout redirects', async () => {
      const requestEv = createRequestEv();
      const target = makeLoader('loader-id', () => 'secret');
      const nestedGuard = makeLoader('nested-guard', () => {
        throw new RedirectMessage();
      });
      await expect(
        loaderHandler(
          [target, target, nestedGuard] as any,
          undefined,
          0,
          [1, 3, 3]
        )(requestEv as any)
      ).rejects.toBeInstanceOf(RedirectMessage);

      expect(target.__qrl.call).not.toHaveBeenCalled();
      expect(requestEv.send).not.toHaveBeenCalled();
    });

    it("still runs a layout's loaders for a page loader request", async () => {
      const requestEv = createRequestEv();
      const layoutLoader = makeLoader('layout-guard', () => 'layout-data');
      const pageLoader = makeLoader('loader-id', () => 'page-data');
      await loaderHandler(
        [layoutLoader, pageLoader] as any,
        undefined,
        0,
        [1, 2]
      )(requestEv as any);

      expect(layoutLoader.__qrl.call).toHaveBeenCalledTimes(1);
      expect(pageLoader.__qrl.call).toHaveBeenCalledTimes(1);
    });

    it('still runs a plugin guard a descendant page re-exports for a layout loader request', async () => {
      const requestEv = createRequestEv();
      const pluginGuard = makeLoader('plugin-guard', () => 'guard');
      const layoutLoader = makeLoader('loader-id', () => 'layout-data');
      const pageLoader = makeLoader('page-loader', () => {
        throw new Error('page loader should not run');
      });
      await loaderHandler(
        [pluginGuard, layoutLoader, pageLoader, pluginGuard] as any,
        undefined,
        1,
        [2, 4]
      )(requestEv as any);

      expect(pluginGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(pageLoader.__qrl.call).not.toHaveBeenCalled();
      expect(layoutLoader.__qrl.call).toHaveBeenCalledTimes(1);
    });

    it('runs every guard when the requested loader is only exported by a plugin', async () => {
      const requestEv = createRequestEv();
      const pluginTarget = makeLoader('loader-id', () => 'plugin-data');
      const pluginGuard = makeLoader('plugin-guard', () => 'guard');
      const layoutGuard = makeLoader('layout-guard', () => 'layout');
      const pageGuard = makeLoader('page-guard', () => 'page');
      await loaderHandler(
        [pluginTarget, pluginGuard, layoutGuard, pageGuard] as any,
        undefined,
        2,
        [3, 4]
      )(requestEv as any);

      expect(pluginGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(layoutGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(pageGuard.__qrl.call).toHaveBeenCalledTimes(1);
      expect(pluginTarget.__qrl.call).toHaveBeenCalledTimes(1);
    });
  });

  it('sends a ServerError from the loader with Cache-Control: no-store over the loader option', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => {
          throw new ServerError(404, 'No such product');
        }),
      },
      __cacheControl: 60,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.send).toHaveBeenCalledOnce();
    expect(requestEv.headers.get('Cache-Control')).toBe('no-store');
  });

  it('sends a ServerError from the loader with Cache-Control: no-store over a header set by middleware', async () => {
    const requestEv = createRequestEv();
    requestEv.headers.set('Cache-Control', 'public, max-age=60');
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => {
          throw new ServerError(404, 'No such product');
        }),
      },
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.send).toHaveBeenCalledOnce();
    expect(requestEv.headers.get('Cache-Control')).toBe('no-store');
  });

  it('sends a fail() result from the loader with Cache-Control: no-store over the loader option', async () => {
    const requestEv = createRequestEv();
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => ({ failed: true, message: 'Out of stock' })),
      },
      __cacheControl: 60,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(requestEv.send).toHaveBeenCalledOnce();
    expect(requestEv.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 404 when the requested loader is not available on the matched route', async () => {
    const requestEv = createRequestEv();

    await loaderHandler([])(requestEv as any);

    expect(requestEv.json).toHaveBeenCalledWith(404, { error: 'Loader not found' });
    expect(requestEv.send).not.toHaveBeenCalled();
  });

  it('treats empty normalized eTags as absent', async () => {
    const requestEv = createRequestEv();
    const cacheKey = vi.fn(() => null);
    const loader = {
      __id: 'loader-id',
      __qrl: {
        call: vi.fn(async () => 'loader-value'),
      },
      __validators: undefined,
      __eTag: '""',
      __cacheKey: cacheKey,
      __search: undefined,
    };

    await loaderHandler([loader as any])(requestEv as any);

    expect(cacheKey).toHaveBeenCalledWith(expect.any(Object), '');
    expect(requestEv.headers.has('ETag')).toBe(false);
    expect(requestEv.send).toHaveBeenCalledWith(200, expect.any(String));
  });

  it('passes route params to a strict loader whose path differs from the request path', async () => {
    const previousStrictLoaders = globalThis.__STRICT_LOADERS__;
    globalThis.__STRICT_LOADERS__ = true;
    try {
      const requestEv = createRequestEv();
      requestEv.url = new URL('http://localhost/item/123');
      const loaderFn = vi.fn(async () => 'loader-value');
      const loader = {
        __id: 'loader-id',
        __qrl: { call: loaderFn },
        __validators: undefined,
        __eTag: undefined,
        __cacheKey: undefined,
        __search: undefined,
      };

      await loaderHandler([loader as any], {
        $loaderPaths$: { 'loader-id': '/item/123/' },
        $loaderParams$: { 'loader-id': { id: '123' } },
      })(requestEv as any);

      expect(loaderFn).toHaveBeenCalledOnce();
      const loaderEv = (loaderFn.mock.calls[0] as unknown[])[1] as RequestEvent;
      expect(loaderEv.pathname).toBe('/item/123/');
      expect(loaderEv.params).toEqual({ id: '123' });
    } finally {
      globalThis.__STRICT_LOADERS__ = previousStrictLoaders;
    }
  });
});
