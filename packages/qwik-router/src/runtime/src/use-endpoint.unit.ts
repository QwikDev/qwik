import { _serialize } from '@qwik.dev/core/internal/serializer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLoaderName } from '../../middleware/request-handler/request-path';
import { FULLPATH_HEADER, ROUTE_PATH_HEADER, fetchRouteLoaderData } from './route-loaders';
import { fetchRouteData } from './prefetch-route';
import { submitAction } from './use-endpoint';
import { loadRoute } from './routing';
import type { RouteData } from './types';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('submitAction', () => {
  const makeJsonResponse = async (payload: object, status = 200) =>
    new Response(await _serialize(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  it('detaches checks started before and during the POST', async () => {
    const url = new URL('https://qwik.dev/orders/');
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => (finish = resolve));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ p: '/before/' }))
      .mockResolvedValueOnce(await makeJsonResponse({ result: {} }))
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(Response.json({ p: '/after/' }));
    vi.stubGlobal('fetch', fetch);

    const before = fetchRouteData(url, 'test').check;
    const action = submitAction({ id: 'save', data: {} } as any, url);
    const during = fetchRouteData(url, 'test').check;
    await action;
    const after = fetchRouteData(url, 'test', new AbortController().signal).check;
    finish(Response.json({ p: '/during/' }));
    expect(await Promise.all([before, during, after])).toEqual([
      { p: '/before/' },
      { p: '/during/' },
      { p: '/after/' },
    ]);
  });

  it('returns HTTP redirects without navigating from the transport', async () => {
    const response = new Response(null);
    Object.defineProperties(response, {
      redirected: { value: true },
      url: { value: 'https://qwik.dev/next/' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const location = { origin: 'https://qwik.dev', href: 'https://qwik.dev/old/' };
    vi.stubGlobal('location', location);
    const result = await submitAction({ id: 'act-a', data: {} } as any, new URL(location.href));
    expect(result).toEqual({
      status: 200,
      result: undefined,
      redirect: new URL('https://qwik.dev/next/'),
    });
    expect(location.href).toBe('https://qwik.dev/old/');
  });

  it('submits to the page origin for a path that starts with //: //evil.com/ posts to /evil.com/', async () => {
    const fetchMock = vi.fn().mockResolvedValue(await makeJsonResponse({ result: undefined }));
    vi.stubGlobal('fetch', fetchMock);

    await submitAction({ id: 'act-a', data: {} } as any, new URL('https://qwik.dev//evil.com/'));

    expect(fetchMock.mock.calls[0][0]).toMatch(/^\/evil\.com\/\?/);
  });

  it('clears action.data immediately after capture to prevent re-submission on task rerun', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(await makeJsonResponse({ result: { ok: true } }))
    );

    const action = { id: 'act-a', data: { name: 'Ada' } };
    await submitAction(action as any, new URL('https://qwik.dev/test/'));

    expect(action.data).toBeUndefined();
  });

  it('clears action.data even when fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));

    const action = { id: 'act-a', data: { field: 'value' } };
    await expect(submitAction(action as any, new URL('https://qwik.dev/test/'))).rejects.toThrow(
      'network error'
    );

    expect(action.data).toBeUndefined();
  });

  it('rejects non-JSON responses without exposing the response body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<h1>private proxy error</h1>', { status: 502 }))
    );

    await expect(
      submitAction({ id: 'act-a', data: {} } as any, new URL('https://qwik.dev/test/'))
    ).rejects.toEqual(new Error('Unexpected action response (502): expected JSON'));
  });

  it('preserves route search params when appending the action id', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(await makeJsonResponse({ result: { ok: true } }));
    vi.stubGlobal('fetch', fetchSpy);

    await submitAction(
      { id: 'act-a', data: {} } as any,
      new URL('https://qwik.dev/test/?foo=bar&tag=a&tag=b')
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      '/test/?foo=bar&tag=a&tag=b&qaction=act-a',
      expect.any(Object)
    );
  });

  it('replaces any existing action id in route search params', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(await makeJsonResponse({ result: { ok: true } }));
    vi.stubGlobal('fetch', fetchSpy);

    await submitAction(
      { id: 'act-a', data: {} } as any,
      new URL('https://qwik.dev/test/?qaction=act-b&foo=bar&qaction=act-c')
    );

    expect(fetchSpy).toHaveBeenCalledWith('/test/?qaction=act-a&foo=bar', expect.any(Object));
  });

  it('returns result and status from JSON action response', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          await makeJsonResponse({ result: { ok: true }, loaderHashes: ['hash-1'] }, 200)
        )
    );

    const result = await submitAction(
      { id: 'act-a', data: {} } as any,
      new URL('https://qwik.dev/test/')
    );

    expect(result).toEqual({
      status: 200,
      result: { ok: true },
      loaderHashes: ['hash-1'],
      redirect: undefined,
    });
  });

  it('reflects non-200 status from action response (fail/validator)', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          await makeJsonResponse({ result: { failed: true, message: 'bad' } }, 422)
        )
    );

    const result = await submitAction(
      { id: 'act-a', data: {} } as any,
      new URL('https://qwik.dev/test/')
    );

    expect(result).toMatchObject({ status: 422, result: { failed: true } });
  });
});

describe('fetchRouteLoaderData', () => {
  it.each([
    { key: '_W', path: 'a%3Fb%23c%25d%2Fe', value: 'a?b#c%d/e' },
    { key: '_W', path: 'prea%3Fbpost', value: 'a?b', prefix: 'pre', suffix: 'post' },
    { key: '_A', path: 'a%3Fb/c%23d%25', value: 'a?b/c#d%' },
    { key: '_A', path: '', value: '' },
  ])('preserves encoded rewrite loader paths for $key: $path', async (entry) => {
    const parameter = { _P: 'id', _0: entry.prefix, _9: entry.suffix };
    const routes: RouteData = {
      target: {
        [entry.key]: { ...parameter, _R: ['layout'], _I: () => ({}) },
      },
      source: {
        [entry.key]: { ...parameter, _G: `target/${entry.key}` },
      },
    };
    const pageUrl = new URL(`https://qwik.dev/source/${entry.path}?filter=active`);
    const route = await loadRoute(routes, false, pageUrl.pathname);
    expect(route.$params$).toEqual({ id: entry.value });
    const expectedPath = entry.path ? `/target/${entry.path}/` : '/target/';
    expect(route.$loaderPaths$?.layout).toBe(expectedPath);
    const fetchSpy = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);

    await fetchRouteLoaderData('layout', route.$loaderPaths$?.layout, 'dev', { pageUrl });

    const requestedUrl = new URL(fetchSpy.mock.calls[0][0], pageUrl);
    expect(requestedUrl.pathname).toBe(`${expectedPath}${getLoaderName('layout', 'dev')}`);
    expect(requestedUrl.search).toBe('?filter=active');
    expect(requestedUrl.hash).toBe('');
  });

  it('does not fetch an already aborted loader', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const signal = AbortSignal.abort();
    await expect(fetchRouteLoaderData('orders', '/orders/', 'dev', { signal })).rejects.toBe(
      signal.reason
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['fetch', 'body'])('ignores cancellation-resistant %s responses', async (stage) => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const response = new Response('stale');
    const fetchSpy = vi
      .fn()
      .mockImplementationOnce(async () => {
        if (stage === 'fetch') {
          await gate;
        } else {
          vi.spyOn(response, 'text').mockImplementation(async () => {
            await gate;
            return 'stale';
          });
        }
        return response;
      })
      .mockResolvedValueOnce(new Response('fresh'));
    vi.stubGlobal('fetch', fetchSpy);
    const controller = new AbortController();
    const pending = fetchRouteLoaderData('canceled-response', '/a/', 'dev', {
      signal: controller.signal,
    });
    await Promise.resolve();
    controller.abort();
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    finish();
    await rejected;
    expect(await fetchRouteLoaderData('canceled-response', '/a/', 'dev')).toEqual({ raw: 'fresh' });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('returns undefined when the loader is not valid for the current route', async () => {
    await expect(
      fetchRouteLoaderData('loader-hash', undefined, 'manifest-hash')
    ).resolves.toBeUndefined();
  });

  it('bypasses the browser cache when forced', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('', {
        status: 404,
      })
    );
    vi.stubGlobal('fetch', fetchSpy);

    await fetchRouteLoaderData('loader-hash', '/products/123/', 'manifest-hash', {
      pageUrl: new URL('http://localhost/products/123/?view=full'),
      ignoreCache: true,
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      `/products/123/${getLoaderName('loader-hash', 'manifest-hash')}?view=full`,
      expect.objectContaining({
        cache: 'reload',
      })
    );
  });

  it('sends X-Qwik-fullpath when fetching a loader for a deeper page path', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('', {
        status: 404,
      })
    );
    vi.stubGlobal('fetch', fetchSpy);

    await fetchRouteLoaderData('loader-hash', '/products/123/', 'manifest-hash', {
      pageUrl: new URL('http://localhost/products/123/view/?tab=details'),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      `/products/123/${getLoaderName('loader-hash', 'manifest-hash')}?tab=details`,
      expect.objectContaining({
        headers: {
          [FULLPATH_HEADER]: '/products/123/view/',
        },
      })
    );
  });

  it('keeps strict loader paths out of X-Qwik-fullpath', async () => {
    vi.stubGlobal('__STRICT_LOADERS__', true);
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('', {
        status: 404,
      })
    );
    vi.stubGlobal('fetch', fetchSpy);

    await fetchRouteLoaderData('root-loader', '/', 'manifest-hash', {
      pageUrl: new URL('http://localhost/products/123/?view=full'),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      `/${getLoaderName('root-loader', 'manifest-hash')}?view=full`,
      expect.objectContaining({
        headers: {
          [ROUTE_PATH_HEADER]: '/products/123/',
        },
      })
    );
  });

  it('reads the target of a marked loader redirect', async () => {
    const redirect = { r: '/login/' };
    const response = new Response(await _serialize(redirect), {
      headers: { 'X-Qwik-Redirect': '1' },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));

    expect(await fetchRouteLoaderData('orders', '/orders/', 'dev')).toEqual(redirect);
  });

  it('converts unfollowed HTTP redirects into loader redirects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('', {
          status: 302,
          headers: {
            Location: '/login/',
          },
        })
      )
    );

    await expect(
      fetchRouteLoaderData('loader-hash', '/products/123/', 'manifest-hash', {
        pageUrl: new URL('http://localhost/products/123/?view=full'),
      })
    ).resolves.toEqual({ r: '/login/' });
  });
});
