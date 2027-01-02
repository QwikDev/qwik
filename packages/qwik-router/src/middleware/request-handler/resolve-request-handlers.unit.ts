import { _regSymbol } from '@qwik.dev/core/internal';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import {
  getPathname,
  fixStaticTrailingSlash,
  fixTrailingSlash,
  resolveRequestHandlers,
  streamServerFunctionResult,
  renderQwikMiddleware,
} from './resolve-request-handlers-core';
import { RequestEvHttpStatusMessage, RequestEvSharedActionId } from './request-event-core';
import { createRequestEvent } from './request-event-core';
import { RedirectMessage } from './redirect-handler';
import { isContentType } from './request-utils';
import type { RequestEvent, ServerRequestEvent } from './types';
import { checkCSRF } from './resolve-request-handlers-core';
import type { LoadedRoute, RouteModule } from '../../runtime/src/types';
import { ServerError } from '@qwik.dev/router/middleware/request-handler';
import { getLoaderName, IsQLoader, QLoaderId } from './request-path';
import { getRouteLoaderValues } from '../../runtime/src/route-loaders';
import { loadRoute } from '../../runtime/src/routing';

const { prerenderedPaths } = vi.hoisted(() => ({ prerenderedPaths: new Set<string>() }));
vi.mock('./static-paths', () => ({
  isStaticPath: (method: string, url: URL) =>
    (method === 'GET' || method === 'HEAD') && prerenderedPaths.has(url.pathname),
}));

function createMockServerRequestEvent(
  url = 'http://localhost:3000/test',
  method = 'GET'
): ServerRequestEvent {
  const mockRequest = new Request(url, { method });

  return {
    mode: 'server',
    url: new URL(url),
    locale: undefined,
    platform: {},
    request: mockRequest,
    env: {
      get: vi.fn(),
    },
    getClientConn: vi.fn(() => ({ ip: '127.0.0.1' })),
    getWritableStream: vi.fn(() => {
      const writer = {
        write: vi.fn(),
        close: vi.fn(),
      };
      return {
        getWriter: () => writer,
        locked: false,
        pipeTo: vi.fn(),
      } as any;
    }),
  };
}

const justHiModule = { default: () => 'hi' };
const mockRoute: LoadedRoute = { $routeName$: '/', $params$: {}, $mods$: [justHiModule] };
function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}
function createMockRequestEvent(
  url = 'http://localhost:3000/test',
  trailingSlash = true,
  method = 'GET'
) {
  globalThis.__NO_TRAILING_SLASH__ = !trailingSlash;
  const serverRequestEv = createMockServerRequestEvent(url, method);
  return createRequestEvent(serverRequestEv, mockRoute, [], '/', vi.fn());
}

describe('resolve-request-handler', () => {
  describe('streamed SSR disconnect', () => {
    const createStreamingRequest = () => {
      const abortController = new AbortController();
      const { readable, writable } = new TransformStream<Uint8Array>();
      const request = new Request('http://localhost:3000/slow/', {
        signal: abortController.signal,
      });
      const serverRequestEv = {
        ...createMockServerRequestEvent(),
        request,
        getWritableStream: () => writable,
      };
      return {
        abortController,
        reader: readable.getReader(),
        requestEv: createRequestEvent(serverRequestEv, mockRoute, [], '/', vi.fn()),
      };
    };

    it('finishes a render when the client disconnects after the first chunk', async () => {
      const { abortController, reader, requestEv } = createStreamingRequest();
      const firstChunkRead = createDeferred();
      const render = vi.fn(async ({ stream }: any) => {
        await stream.write('shell');
        await firstChunkRead.promise;
        await stream.write('state after disconnect');
        return { flushes: 2, size: 27, isStatic: false, timing: {} };
      });
      const run = renderQwikMiddleware(render as any)(requestEv);

      await reader.read();
      abortController.abort();
      await reader.cancel(undefined);
      firstChunkRead.resolve();

      await expect(run).resolves.toBeUndefined();
    });

    it('preserves an application error after the client disconnects', async () => {
      const { abortController, reader, requestEv } = createStreamingRequest();
      const firstChunkRead = createDeferred();
      const renderError = new Error('render crashed');
      const render = vi.fn(async ({ stream }: any) => {
        await stream.write('shell');
        await firstChunkRead.promise;
        await stream.write('ignored after disconnect');
        throw renderError;
      });
      const run = renderQwikMiddleware(render as any)(requestEv);

      await reader.read();
      abortController.abort();
      await reader.cancel(undefined);
      firstChunkRead.resolve();

      await expect(run).rejects.toBe(renderError);
    });
  });

  describe('getPathname', () => {
    it('should handle pathname with trailing slash', () => {
      globalThis.__NO_TRAILING_SLASH__ = false;
      expect(getPathname(new URL('http://server/path?foo=bar#hash'))).toBe('/path/?foo=bar#hash');
      globalThis.__NO_TRAILING_SLASH__ = true;
      expect(getPathname(new URL('http://server/path/?foo=bar#hash'))).toBe('/path?foo=bar#hash');
    });

    it('should remove internal search params', () => {
      globalThis.__NO_TRAILING_SLASH__ = false;
      expect(getPathname(new URL('http://server/path?qaction=123&qdata=data'))).toBe('/path/');
      globalThis.__NO_TRAILING_SLASH__ = true;
      expect(getPathname(new URL('http://server/path?foo=1&qfunc=f&bar=2'))).toBe(
        '/path?foo=1&bar=2'
      );
      expect(getPathname(new URL('http://server/path?foo=1&qloaders=f&bar=2'))).toBe(
        '/path?foo=1&bar=2'
      );
    });
  });

  describe('isContentType', () => {
    it('should correctly identify form/data', () => {
      const headers = new Headers({
        'content-type':
          'multipart/form-data; boundary=---------------------------5509475224001460121912752931',
      });
      expect(isContentType(headers, 'multipart/form-data')).toBe(true);
    });

    it('should correctly identify type with mixed casing', () => {
      const headers = new Headers({
        'content-type': 'tEXt/PlaiN; charset=utf-8',
      });
      expect(isContentType(headers, 'text/plain')).toBe(true);
    });

    it('should split on comma to prevent Content-Type smuggling', () => {
      const headers = new Headers({
        'content-type': 'application/x-www-form-urlencoded, bypass',
      });
      expect(isContentType(headers, 'application/x-www-form-urlencoded')).toBe(true);
    });
  });

  describe('page middleware for q-loader requests', () => {
    it.each([
      { pluginTarget: false, devPreload: false },
      { pluginTarget: true, devPreload: false },
      { pluginTarget: false, devPreload: true },
    ])(
      'runs guards for a layout loader request (plugin target: $pluginTarget, dev preload: $devPreload)',
      async ({ pluginTarget, devPreload }) => {
        const makeLoader = (id: string) =>
          Object.assign(vi.fn(), {
            __brand: 'server_loader',
            __id: id,
            __blocking: true,
            __qrl: { call: vi.fn(async () => id), getHash: () => id },
          });
        const pluginGuard = makeLoader('plugin-guard');
        const layoutLoader = makeLoader('layout-loader');
        const layoutGuard = makeLoader('layout-guard');
        const pageLoader = makeLoader('page-loader');
        const route: LoadedRoute = {
          $routeName$: '/',
          $params$: {},
          $mods$: [
            {},
            { useLayout: layoutLoader, useGuard: layoutGuard },
            {
              default: vi.fn(),
              usePage: pageLoader,
              useGuard: pluginGuard,
              ...(devPreload && { __preloadedRouteLoader: layoutLoader }),
            },
          ] as any,
        };
        const handlers = resolveRequestHandlers(
          [
            pluginTarget
              ? { useGuard: pluginGuard, useLayout: layoutLoader }
              : { useGuard: pluginGuard },
          ] as any,
          route,
          'GET',
          false,
          vi.fn()
        );
        const ev = {
          sharedMap: new Map<string, unknown>([
            [IsQLoader, true],
            [QLoaderId, 'layout-loader'],
          ]),
          headers: new Headers(),
          request: new Request('http://localhost/'),
          url: new URL('http://localhost/'),
          params: {},
          cacheControl: vi.fn(),
          send: vi.fn(),
          status: vi.fn(() => 200),
        };

        await handlers[5](ev as any);

        expect(pluginGuard.__qrl.call).toHaveBeenCalledTimes(1);
        expect(layoutGuard.__qrl.call).toHaveBeenCalledTimes(1);
        expect(layoutLoader.__qrl.call).toHaveBeenCalledTimes(1);
        expect(pageLoader.__qrl.call).not.toHaveBeenCalled();
        expect(ev.send).toHaveBeenCalledWith(200, expect.any(String));
      }
    );

    it('does not run root index middleware for a root layout loader request', async () => {
      const layoutLoader = vi.fn() as any;
      layoutLoader.__brand = 'server_loader';
      layoutLoader.__id = 'layout-loader';
      const pageOnRequest = vi.fn();
      const route: LoadedRoute = {
        $routeName$: '/',
        $params$: {},
        $mods$: [
          { useLayoutData: layoutLoader },
          { default: vi.fn(), onRequest: pageOnRequest },
        ] as any,
      };

      const handlers = resolveRequestHandlers(undefined, route, 'GET', false, vi.fn());

      await handlers[4]({
        sharedMap: new Map([
          [IsQLoader, true],
          [QLoaderId, 'layout-loader'],
        ] as any),
      } as any);

      expect(pageOnRequest).not.toHaveBeenCalled();
    });

    it('runs page middleware for a synthetic preloaded loader export on that page module', async () => {
      const pageLoader = vi.fn() as any;
      pageLoader.__brand = 'server_loader';
      pageLoader.__id = 'page-loader';
      const pageOnRequest = vi.fn();
      const route: LoadedRoute = {
        $routeName$: '/',
        $params$: {},
        $mods$: [
          {},
          { default: vi.fn(), onRequest: pageOnRequest, __preloadedRouteLoader: pageLoader },
        ] as any,
      };

      const handlers = resolveRequestHandlers(undefined, route, 'GET', false, vi.fn());

      await handlers[4]({
        sharedMap: new Map([
          [IsQLoader, true],
          [QLoaderId, 'page-loader'],
        ] as any),
      } as any);

      expect(pageOnRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe('server function request isolation', () => {
    it('calls a registered server function with request arguments and context', async () => {
      const hash = 'validatedServerFunction123';
      const execute = vi.fn(function (this: unknown, value: number) {
        return value + 1;
      });
      _regSymbol(execute, hash);
      const route = {
        $routeName$: '/',
        $params$: {},
        $mods$: [{ default: vi.fn() }],
      } as LoadedRoute;
      const handlers = resolveRequestHandlers(undefined, route, 'POST', false, vi.fn());
      const ev = {
        query: new URLSearchParams({ qfunc: hash }),
        request: new Request('http://localhost/', {
          method: 'POST',
          headers: {
            'X-QRL': hash,
            'Content-Type': 'application/qwik-json',
          },
        }),
        error: vi.fn((status, message) => ({ status, message })),
        exit: vi.fn(),
        parseBody: vi.fn(async () => [[41]]),
        sharedMap: new Map(),
        headers: new Headers(),
        send: vi.fn(),
      } as any;
      await handlers[2](ev);
      expect(execute).toHaveBeenCalledWith(41);
      expect(execute.mock.contexts[0]).toBe(ev);
      expect(ev.send).toHaveBeenCalledWith(200, expect.any(String));
    });

    it.each(['GET', 'POST'])(
      'rejects unknown server functions before parsing the %s request',
      async (method) => {
        const routeOnRequest = vi.fn();
        const routeLoader = vi.fn() as any;
        routeLoader.__brand = 'server_loader';
        routeLoader.__id = 'route-loader';
        const route: LoadedRoute = {
          $routeName$: '/public/',
          $params$: {},
          $mods$: [
            {
              default: vi.fn(),
              onRequest: routeOnRequest,
              useRouteData: routeLoader,
            },
          ] as any,
        };

        const handlers = resolveRequestHandlers(undefined, route, method, false, vi.fn());
        const ev = {
          query: new URLSearchParams('qfunc=missing-hash'),
          request: new Request('http://localhost/public/?qfunc=missing-hash', {
            method,
            headers: {
              'X-QRL': 'missing-hash',
              'Content-Type': 'application/qwik-json',
            },
          }),
          error: vi.fn((status: number, message: string) => ({ status, message })),
          exit: vi.fn(),
          parseBody: vi.fn(async () => [[]]),
          headers: new Headers(),
        } as any;

        await expect(handlers[2](ev)).rejects.toEqual({ status: 500, message: 'Invalid request' });

        expect(ev.parseBody).not.toHaveBeenCalled();
        expect(ev.exit).toHaveBeenCalledTimes(1);
        expect(routeOnRequest).not.toHaveBeenCalled();
        expect(routeLoader).not.toHaveBeenCalled();
      }
    );

    it('keeps server plugin middleware before server functions', () => {
      const serverPluginOnRequest = vi.fn();
      const routeOnRequest = vi.fn();
      const route: LoadedRoute = {
        $routeName$: '/public/',
        $params$: {},
        $mods$: [{ default: vi.fn(), onRequest: routeOnRequest }] as any,
      };

      const handlers = resolveRequestHandlers(
        [{ onRequest: serverPluginOnRequest }] as any,
        route,
        'POST',
        false,
        vi.fn()
      );

      expect(handlers[2]).toBe(serverPluginOnRequest);
      expect(handlers[3]).not.toBe(routeOnRequest);
      expect(handlers[4]).toBe(fixTrailingSlash);
      handlers[5]({ sharedMap: new Map() } as any);
      expect(routeOnRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe('checkCSRF', () => {
    it('should throw for cross-origin form submissions', () => {
      const ev: any = {
        request: {
          headers: new Headers({
            'content-type': 'text/plain; charset=utf-8',
            origin: 'http://evil.com',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      expect(() => checkCSRF(ev)).toThrow(/CSRF check failed/);
    });

    it('should throw for mixed type casing form submissions', () => {
      const ev: any = {
        request: {
          headers: new Headers({
            'content-type': 'TexT/pLaIn; charset=utf-8',
            origin: 'http://server/path',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      expect(() => checkCSRF(ev)).toThrow(/CSRF check failed/);
    });

    it('should throw for missing content-type header form submissions', () => {
      const ev: any = {
        request: {
          headers: new Headers({
            origin: 'http://server/path',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      expect(() => checkCSRF(ev)).toThrow(/CSRF check failed/);
    });

    it.each(['text/plain; charset=utf-8', 'text/ping'])('should allow same-origin %s', (type) => {
      const ev: any = {
        request: {
          headers: new Headers({
            'content-type': type,
            origin: 'http://server',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      // Should not throw
      checkCSRF(ev);
    });

    it('should allow when lax-proto and only scheme differs', () => {
      const ev: any = {
        request: {
          headers: new Headers({
            'content-type': 'text/plain; charset=utf-8',
            origin: 'https://server',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      // Should not throw
      checkCSRF(ev, 'lax-proto');
    });

    it.each(['application/json', 'text/ping'])('should reject cross-origin %s', (type) => {
      const ev: any = {
        request: {
          headers: new Headers({
            'content-type': type,
            origin: 'http://evil.com',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      expect(() => checkCSRF(ev)).toThrow(/CSRF check failed/);
    });

    it('should reject requests without an Origin header regardless of content type', () => {
      const ev: any = {
        request: { headers: new Headers({ 'content-type': 'application/json' }) },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      expect(() => checkCSRF(ev)).toThrow(/CSRF check failed/);
    });

    it('should throw for Content-Type smuggling via comma', () => {
      const ev: any = {
        request: {
          headers: new Headers({
            'content-type': 'application/x-www-form-urlencoded, bypass',
            origin: 'http://server/path',
          }),
        },
        url: new URL('http://server/path'),
        method: 'POST',
        error: (status: number, msg: string) => new Error(msg),
      };

      expect(() => checkCSRF(ev)).toThrow(/CSRF check failed/);
    });
  });

  describe('fixTrailingSlash', () => {
    describe('protocol-relative URL prevention', () => {
      it('should prevent redirect with protocol-relative URL //evil.com', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000//evil.com', true);

        fixTrailingSlash(requestEv);
      });

      it('should prevent redirect with multiple leading slashes ///evil.com', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000///evil.com', true);

        fixTrailingSlash(requestEv);
      });

      it('should prevent redirect with protocol-relative URL //evil.com/path', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000//evil.com/path', true);

        fixTrailingSlash(requestEv);
      });
    });

    describe('trailing slash enforcement', () => {
      it('should add trailing slash when trailingSlash is true and path has no slash', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/about', true);

        expect(() => fixTrailingSlash(requestEv)).toThrow(RedirectMessage);
        expect(requestEv.headers.get('Location')).toBe('/about/');
      });

      it('should not redirect when trailingSlash is true and path has slash', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/about/', true);

        fixTrailingSlash(requestEv);
      });

      it('should remove trailing slash when trailingSlash is false and path has slash', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/about/', false);

        expect(() => fixTrailingSlash(requestEv)).toThrow(RedirectMessage);
        expect(requestEv.headers.get('Location')).toBe('/about');
      });

      it('should not redirect when trailingSlash is false and path has no slash', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/about', false);

        fixTrailingSlash(requestEv);
      });

      it('should preserve query string in redirect', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/about?foo=bar', true);

        expect(() => fixTrailingSlash(requestEv)).toThrow(RedirectMessage);
        expect(requestEv.headers.get('Location')).toBe('/about/?foo=bar');
      });

      it('should not redirect .html files', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/page.html', true);

        fixTrailingSlash(requestEv);
      });

      it('should not redirect basePathname', () => {
        const requestEv = createMockRequestEvent('http://localhost:3000/', true);

        fixTrailingSlash(requestEv);
      });
    });
  });

  describe('fixStaticTrailingSlash', () => {
    beforeEach(() => {
      prerenderedPaths.clear();
    });

    it('should redirect to the trailing slash path when it is prerendered', () => {
      prerenderedPaths.add('/docs/getting-started/');
      const requestEv = createMockRequestEvent('http://localhost:3000/docs/getting-started', true);

      expect(() => fixStaticTrailingSlash(requestEv)).toThrow(RedirectMessage);
      expect(requestEv.headers.get('Location')).toBe('/docs/getting-started/');
    });

    it('should preserve the query string in the redirect', () => {
      prerenderedPaths.add('/docs/getting-started/');
      const requestEv = createMockRequestEvent(
        'http://localhost:3000/docs/getting-started?foo=bar',
        true
      );

      expect(() => fixStaticTrailingSlash(requestEv)).toThrow(RedirectMessage);
      expect(requestEv.headers.get('Location')).toBe('/docs/getting-started/?foo=bar');
    });

    it('should not redirect when the trailing slash path is not prerendered', () => {
      const requestEv = createMockRequestEvent('http://localhost:3000/does-not-exist', true);

      fixStaticTrailingSlash(requestEv);
      expect(requestEv.headers.get('Location')).toBeNull();
    });

    it('should remove the trailing slash when trailingSlash is false and the path is prerendered', () => {
      prerenderedPaths.add('/docs/getting-started');
      const requestEv = createMockRequestEvent(
        'http://localhost:3000/docs/getting-started/',
        false
      );

      expect(() => fixStaticTrailingSlash(requestEv)).toThrow(RedirectMessage);
      expect(requestEv.headers.get('Location')).toBe('/docs/getting-started');
    });

    it('should redirect a HEAD request', () => {
      prerenderedPaths.add('/docs/getting-started/');
      const requestEv = createMockRequestEvent(
        'http://localhost:3000/docs/getting-started',
        true,
        'HEAD'
      );

      expect(() => fixStaticTrailingSlash(requestEv)).toThrow(RedirectMessage);
      expect(requestEv.headers.get('Location')).toBe('/docs/getting-started/');
    });

    it('should not redirect a non-GET request', () => {
      prerenderedPaths.add('/docs/getting-started/');
      const requestEv = createMockRequestEvent(
        'http://localhost:3000/docs/getting-started',
        true,
        'POST'
      );

      fixStaticTrailingSlash(requestEv);
      expect(requestEv.headers.get('Location')).toBeNull();
    });

    it('should not redirect a protocol-relative pathname', () => {
      prerenderedPaths.add('//evil.com/');
      const requestEv = createMockRequestEvent('http://localhost:3000//evil.com', true);

      fixStaticTrailingSlash(requestEv);
      expect(requestEv.headers.get('Location')).toBeNull();
    });
  });

  describe('trailing slash handler selection', () => {
    it('should use fixTrailingSlash for a matched page route', () => {
      const handlers = resolveRequestHandlers(undefined, mockRoute, 'GET', false, vi.fn());

      expect(handlers).toContain(fixTrailingSlash);
      expect(handlers).not.toContain(fixStaticTrailingSlash);
    });

    it('should use fixStaticTrailingSlash for a not-found page route', () => {
      const notFoundRoute: LoadedRoute = { ...mockRoute, $notFound$: true };

      const handlers = resolveRequestHandlers(undefined, notFoundRoute, 'GET', false, vi.fn());

      expect(handlers).toContain(fixStaticTrailingSlash);
      expect(handlers).not.toContain(fixTrailingSlash);
    });
  });

  describe('trailing slash redirect order', () => {
    const createRun = (
      request: Request,
      { notFound = false, noTrailingSlash = false, action }: any = {}
    ) => {
      globalThis.__NO_TRAILING_SLASH__ = noTrailingSlash;
      const calls: string[] = [];
      const route: LoadedRoute = {
        $routeName$: '/account/',
        $params$: {},
        $notFound$: notFound,
        $mods$: [
          { onRequest: () => void calls.push('layout onRequest') },
          {
            default: () => 'page',
            onGet: () => void calls.push('page onGet'),
            useAction: action,
          },
        ] as any,
      };
      const plugin = { onRequest: () => void calls.push('plugin onRequest') } as RouteModule;
      const handlers = resolveRequestHandlers(
        [plugin],
        route,
        request.method,
        false,
        () => void calls.push('render')
      );
      const requestEv = createRequestEvent(
        { ...createMockServerRequestEvent(request.url), request },
        route,
        handlers,
        '/',
        vi.fn()
      );
      return { calls, requestEv };
    };

    beforeEach(() => {
      prerenderedPaths.clear();
      return () => {
        globalThis.__NO_TRAILING_SLASH__ = false;
      };
    });

    it.each([
      { noTrailingSlash: false, notFound: false, path: '/account?x=1', location: '/account/?x=1' },
      { noTrailingSlash: true, notFound: false, path: '/account/?x=1', location: '/account?x=1' },
      { noTrailingSlash: false, notFound: true, path: '/account?x=1', location: '/account/?x=1' },
    ])(
      'GIVEN noTrailingSlash=$noTrailingSlash and notFound=$notFound WHEN $path is requested THEN it redirects to $location before route middleware',
      async ({ path, location, ...options }) => {
        if (options.notFound) {
          prerenderedPaths.add('/account/');
        }
        const { calls, requestEv } = createRun(
          new Request(`http://localhost:3000${path}`),
          options
        );

        await expect(requestEv.next()).rejects.toThrow(RedirectMessage);

        expect(requestEv.status()).toBe(301);
        expect(requestEv.headers.get('Location')).toBe(location);
        expect(calls).toEqual(['plugin onRequest']);
      }
    );

    it('GIVEN the canonical URL THEN route middleware and the render run', async () => {
      const { calls, requestEv } = createRun(new Request('http://localhost:3000/account/?x=1'));

      await requestEv.next();

      expect(calls).toEqual(['plugin onRequest', 'layout onRequest', 'page onGet', 'render']);
    });

    it('GIVEN noTrailingSlash=true WHEN the client sends an action to `/account/` THEN the action runs without a redirect', async () => {
      const runAction = vi.fn(() => 'saved');
      const action = Object.assign(vi.fn(), {
        __brand: 'server_action',
        __id: 'save',
        __qrl: { call: runAction, getHash: () => 'save' },
      });
      const { calls, requestEv } = createRun(
        new Request('http://localhost:3000/account/?qaction=save', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: '{}',
        }),
        { action, noTrailingSlash: true }
      );

      await requestEv.next();

      expect(runAction).toHaveBeenCalledTimes(1);
      expect(calls).toEqual(['plugin onRequest', 'layout onRequest']);
    });
  });

  describe('server error handling', () => {
    it('should catch public ServerError instances in page middleware', async () => {
      const route: LoadedRoute = {
        $routeName$: '/',
        $params$: {},
        $mods$: [
          {
            onRequest() {
              throw new ServerError(418, 'teapot');
            },
          } as RouteModule,
          justHiModule as RouteModule,
        ],
        $errorLoader$: [vi.fn(async () => ({ default: () => null }))],
      };
      const renderHandler = vi.fn(async (requestEv: { exit: () => void }) => {
        requestEv.exit();
      });
      const handlers = resolveRequestHandlers(undefined, route, 'GET', true, renderHandler);
      const requestEv = createRequestEvent(
        createMockServerRequestEvent('http://localhost:3000/test/'),
        route,
        handlers,
        '/',
        vi.fn()
      );

      await requestEv.next();

      expect(renderHandler).toHaveBeenCalledOnce();
      expect(requestEv.status()).toBe(418);
      expect(requestEv.sharedMap.get(RequestEvHttpStatusMessage)).toBe('teapot');
    });
  });

  describe('blocking and streamed loaders middleware', () => {
    function makeLoader(
      id: string,
      impl: (...args: any[]) => unknown,
      { blocking = true }: { blocking?: boolean } = {}
    ) {
      const loader: any = () => {};
      loader.__brand = 'server_loader';
      loader.__id = id;
      loader.__qrl = { call: (_thisArg: unknown, ev: unknown) => impl(ev), getHash: () => id };
      loader.__validators = undefined;
      loader.__serializationStrategy = 'never';
      loader.__search = undefined;
      loader.__blocking = blocking;
      return loader;
    }

    function pageRouteWithLoaders(...loaders: unknown[]): LoadedRoute {
      const loaderModule: Record<string, unknown> = {};
      loaders.forEach((loader, i) => (loaderModule[`useData${i}`] = loader));
      return {
        $routeName$: '/',
        $params$: {},
        $mods$: [loaderModule, { default: () => null }] as any,
        $errorLoader$: [vi.fn(async () => ({ default: () => null }))],
      };
    }

    function runPage(route: LoadedRoute, renderHandler: any) {
      globalThis.__NO_TRAILING_SLASH__ = false;
      const handlers = resolveRequestHandlers(undefined, route, 'GET', true, renderHandler);
      const requestEv = createRequestEvent(
        createMockServerRequestEvent('http://localhost:3000/'),
        route,
        handlers,
        '/',
        vi.fn()
      );
      return requestEv;
    }

    const exitRender = () =>
      vi.fn((requestEv: { exit: () => void }) => {
        requestEv.exit();
      });

    it('starts every loader during the request', async () => {
      const blocking = vi.fn(() => 'a');
      const background = vi.fn(() => 'b');
      const route = pageRouteWithLoaders(
        makeLoader('a', blocking),
        makeLoader('b', background, { blocking: false })
      );
      const requestEv = runPage(route, exitRender());

      await requestEv.next();

      expect(blocking).toHaveBeenCalledTimes(1);
      expect(background).toHaveBeenCalledTimes(1);
    });

    it('scopes ancestor loader params to their matched path', async () => {
      const previousStrictLoaders = globalThis.__STRICT_LOADERS__;
      globalThis.__STRICT_LOADERS__ = true;
      try {
        const layoutLoader = vi.fn(() => 'layout');
        const route = pageRouteWithLoaders(makeLoader('layout-loader', layoutLoader));
        Object.assign(route, {
          $routeName$: '/[tenantSlug]/agents/[id]/',
          $params$: { tenantSlug: 'acme', id: '7' },
          $loaderPaths$: { 'layout-loader': '/acme/' },
          $loaderParams$: { 'layout-loader': { tenantSlug: 'acme' } },
        });
        const handlers = resolveRequestHandlers(undefined, route, 'GET', true, exitRender());
        const requestEv = createRequestEvent(
          createMockServerRequestEvent('http://localhost:3000/acme/agents/7/'),
          route,
          handlers,
          '/',
          vi.fn()
        );

        await requestEv.next();

        expect(layoutLoader).toHaveBeenCalledWith(
          expect.objectContaining({ params: { tenantSlug: 'acme' } })
        );
      } finally {
        globalThis.__STRICT_LOADERS__ = previousStrictLoaders;
      }
    });

    it('preserves originalUrl for a strict page loader after a rewrite', async () => {
      const previousStrictLoaders = globalThis.__STRICT_LOADERS__;
      globalThis.__STRICT_LOADERS__ = true;
      try {
        const loaderFn = vi.fn(() => 'page');
        const loader = makeLoader('page', loaderFn);
        loader.__search = [];
        const route = await loadRoute(
          {
            target: {
              _W: {
                _P: 'id',
                _I: () => ({ default: () => null, usePage: loader }),
                _D: ['page'],
              },
            },
          },
          false,
          '/target/42/'
        );
        const originalUrl = new URL('http://localhost:3000/pretty/42/');
        const targetUrl = new URL('http://localhost:3000/target/42/');
        const handlers = resolveRequestHandlers(undefined, route, 'GET', true, exitRender());
        const requestEv = createRequestEvent(
          createMockServerRequestEvent(originalUrl.href),
          route,
          [],
          '/',
          vi.fn()
        );
        requestEv.resetRoute(route, handlers, targetUrl);

        await requestEv.next();

        expect(loaderFn).toHaveBeenCalledWith(
          expect.objectContaining({
            url: targetUrl,
            originalUrl,
            params: { id: '42' },
          })
        );
      } finally {
        globalThis.__STRICT_LOADERS__ = previousStrictLoaders;
      }
    });

    for (const mode of ['document', 'loader']) {
      for (const search of ['', '?ignored=1']) {
        it(`keeps group params scoped at a fallback endpoint for ${mode}${search}`, async () => {
          const previousStrictLoaders = globalThis.__STRICT_LOADERS__;
          globalThis.__STRICT_LOADERS__ = true;
          try {
            const groupFn = vi.fn(() => 'group');
            const pageFn = vi.fn(() => 'page');
            const groupLoader = makeLoader('group', groupFn);
            const pageLoader = makeLoader('page', pageFn);
            groupLoader.__search = [];
            pageLoader.__search = [];
            const pageModule = { default: () => null, usePage: pageLoader };
            const route = await loadRoute(
              {
                k: {
                  _M: [
                    {
                      _L: () => ({ default: () => null, useGroup: groupLoader }),
                      _R: ['group'],
                      area: { _W: { _P: 'id', _I: () => pageModule, _D: ['page'] } },
                    },
                  ],
                  _W: { _P: 'x', _I: () => ({ default: () => null }) },
                },
              },
              false,
              '/k/area/42/'
            );
            expect(route.$loaderPaths$?.group).toBe('/k/area/42/');
            expect(route.$loaderParams$?.group).toEqual({});
            const suffix = mode === 'loader' ? getLoaderName('group', 'manifest') : '';
            const handlers = resolveRequestHandlers(undefined, route, 'GET', true, exitRender());
            const requestEv = createRequestEvent(
              createMockServerRequestEvent(`http://localhost:3000/k/area/42/${suffix}${search}`),
              route,
              handlers,
              '/',
              vi.fn()
            );

            await requestEv.next();

            expect(groupFn).toHaveBeenCalledWith(expect.objectContaining({ params: {} }));
            if (mode === 'document') {
              expect(pageFn).toHaveBeenCalledWith(
                expect.objectContaining({ params: { id: '42' } })
              );
            }
          } finally {
            globalThis.__STRICT_LOADERS__ = previousStrictLoaders;
          }
        });
      }
    }

    it('does not await a streamed loader before render', async () => {
      let release!: () => void;
      const gate = new Promise<string>((resolve) => (release = () => resolve('late')));
      const route = pageRouteWithLoaders(makeLoader('l1', () => gate, { blocking: false }));
      const renderHandler = exitRender();
      const requestEv = runPage(route, renderHandler);

      // Resolves without awaiting the still-pending background loader.
      await requestEv.next();

      expect(renderHandler).toHaveBeenCalledOnce();
      release();
    });

    it('errors the response when a blocking loader errors, before render', async () => {
      const route = pageRouteWithLoaders(
        makeLoader('l1', () => {
          throw new ServerError(401, 'boom');
        })
      );
      const requestEv = runPage(route, exitRender());

      await requestEv.next();

      expect(requestEv.status()).toBe(401);
      expect(requestEv.sharedMap.get(RequestEvHttpStatusMessage)).toBe('boom');
    });

    it('clears resolved route loader data before rendering a ServerError page', async () => {
      const route = pageRouteWithLoaders(
        makeLoader('protected', () => ({ secret: 'hidden' })),
        makeLoader('guard', () => {
          throw new ServerError(401, 'login required');
        })
      );
      const renderHandler = vi.fn((requestEv: RequestEvent) => {
        expect(getRouteLoaderValues(requestEv)).toEqual({});
        requestEv.exit();
      });
      const requestEv = runPage(route, renderHandler);

      await requestEv.next();

      expect(renderHandler).toHaveBeenCalledOnce();
      expect(requestEv.status()).toBe(401);
      expect(requestEv.sharedMap.get(RequestEvHttpStatusMessage)).toBe('login required');
    });

    it('reports the first blocking loader (in route order) that errors', async () => {
      const route = pageRouteWithLoaders(
        makeLoader('first', () => {
          throw new ServerError(401, 'first-error');
        }),
        makeLoader('second', () => {
          throw new ServerError(500, 'second-error');
        })
      );
      const requestEv = runPage(route, exitRender());

      await requestEv.next();

      expect(requestEv.status()).toBe(401);
      expect(requestEv.sharedMap.get(RequestEvHttpStatusMessage)).toBe('first-error');
    });

    it('a failing streamed loader does not affect the response when unread', async () => {
      const route = pageRouteWithLoaders(
        makeLoader(
          'l1',
          () => {
            throw new ServerError(401, 'boom');
          },
          { blocking: false }
        )
      );
      const renderHandler = exitRender();
      const requestEv = runPage(route, renderHandler);

      await expect(requestEv.next()).resolves.toBeUndefined();

      expect(renderHandler).toHaveBeenCalledOnce();
      expect(requestEv.status()).toBe(200);
    });

    it.each([
      ['json', (ev: any) => ev.json(201, { ok: true })],
      ['html', (ev: any) => ev.html(201, '<p>ok</p>')],
      ['text', (ev: any) => ev.text(201, 'ok')],
      ['send', (ev: any) => ev.send(201, 'ok')],
      ['getWritableStream', (ev: any) => ev.getWritableStream()],
      ['exit', (ev: any) => ev.exit()],
      ['rewrite', (ev: any) => ev.rewrite('/other/')],
    ])(
      'a streamed loader cannot answer the page request: its %s() leaves the page at 200',
      async (_method, call) => {
        const answer = vi.fn(call);
        const route = pageRouteWithLoaders(makeLoader('l1', answer, { blocking: false }));
        const renderHandler = exitRender();
        const requestEv = runPage(route, renderHandler);

        await requestEv.next();
        await vi.waitFor(() => expect(answer).toHaveBeenCalled());

        expect(answer.mock.results[0].type).toBe('throw');
        expect(renderHandler).toHaveBeenCalledOnce();
        expect(requestEv.status()).toBe(200);
        expect(requestEv.headersSent).toBe(false);
      }
    );
  });

  describe('action result resolution', () => {
    it('always returns undefined for actions, even when one was submitted', async () => {
      // Loaders must be a pure function of the URL — see route-loader docs and the
      // action-state changeset. resolveValue intentionally hides action state from
      // loaders so MPA inline-render and SPA JSON refetch produce the same result.
      const requestEv = createMockRequestEvent('http://localhost:3000/about/', true);
      const actionA = { __brand: 'server_action', __id: 'action-a' };
      const actionB = { __brand: 'server_action', __id: 'action-b' };

      requestEv.sharedMap.set(RequestEvSharedActionId, 'action-a');
      requestEv.sharedMap.set('@actionResult', { ok: true });

      await expect(requestEv.resolveValue(actionA as any)).resolves.toBeUndefined();
      await expect(requestEv.resolveValue(actionB as any)).resolves.toBeUndefined();
    });
  });

  describe('streamServerFunctionResult', () => {
    // A writable in the post-disconnect state: write/close reject (as Bun's does).
    function makeDisconnectedWritable(): WritableStream<Uint8Array> {
      return new WritableStream<Uint8Array>({
        write() {},
        close() {
          throw new Error('Cannot close a writable stream that is closed or errored');
        },
      });
    }

    function makeStreamingEvent(writable: WritableStream<Uint8Array>): RequestEvent {
      return {
        headers: new Headers(),
        getWritableStream: () => writable,
        signal: new AbortController().signal,
      } as unknown as RequestEvent;
    }

    async function* twoItems(): AsyncGenerator<{ n: number }> {
      yield { n: 0 };
      yield { n: 1 };
    }

    it('does not leak an unhandled rejection when close() rejects on a disconnected client', async () => {
      const fakeQrl = { getHash: () => 'streamServerFn', getSymbol: () => 'streamServerFn' } as any;
      const rejections: unknown[] = [];
      const onUnhandled = (reason: unknown) => rejections.push(reason);
      process.on('unhandledRejection', onUnhandled);
      try {
        const ev = makeStreamingEvent(makeDisconnectedWritable());
        await streamServerFunctionResult(ev, twoItems(), fakeQrl);
        // Let a macrotask elapse so a dropped rejection surfaces before we assert.
        await new Promise((resolve) => setTimeout(resolve, 10));
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
      expect(rejections).toEqual([]);
    });
  });
});
