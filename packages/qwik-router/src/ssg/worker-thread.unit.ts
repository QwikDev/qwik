import { _serialize } from '@qwik.dev/core/internal/serializer';
import { renderToStream, renderToString, type RenderToStreamOptions } from '@qwik.dev/core/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  renderQwikMiddleware,
  resolveRequestHandlers,
} from '../middleware/request-handler/resolve-request-handlers-core';
import { getLoaderName, trimInternalPathname } from '../middleware/request-handler/request-path';
import { ServerError } from '../middleware/request-handler/server-error';
import type { ErrorCodes, RequestEvent } from '../middleware/request-handler/types';
import { runQwikRouter } from '../middleware/request-handler/user-response';
import { routeLoaderQrl } from '../runtime/src/route-loaders';
import { loadRoute } from '../runtime/src/routing';
import type { SsgHandlerOptions, SsgWorkerRenderResult, System } from './types';
import { workerRender } from './worker-thread';

vi.mock('@qwik.dev/core/internal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@qwik.dev/core/internal')>()),
  isDev: false,
}));

const fileEvents: string[] = [];

const deps: Parameters<typeof workerRender>[5] = {
  announceFile: (_pathname, filePath) => {
    fileEvents.push(`announce ${filePath}`);
  },
  loadRoute,
  renderQwikMiddleware,
  resolveRequestHandlers,
  trimInternalPathname,
  runQwikRouter,
  serialize: _serialize,
};

function createSystem() {
  const written = new Map<string, string[]>();
  const sys: System = {
    createMainProcess: null,
    createLogger: async () => ({
      info: () => {},
      warn: () => {},
      error: () => {},
      debug: () => {},
    }),
    getOptions: () => ({}) as any,
    ensureDir: async () => {},
    access: async () => false,
    createWriteStream: (filePath) => {
      fileEvents.push(`write ${filePath}`);
      const chunks: string[] = [];
      written.set(filePath, chunks);
      return {
        write: (chunk: string | Buffer) => {
          chunks.push(chunk.toString());
        },
        end: (callback?: () => void) => callback?.(),
        on: () => {},
      };
    },
    createTimer: () => () => 0,
    getRouteFilePath: (pathname) =>
      `/out${pathname === '/' ? '' : pathname}/index.html`.replace('//', '/'),
    getLoaderFilePath: (pathname, loaderId, manifestHash) =>
      `/out${pathname}${getLoaderName(loaderId, manifestHash)}`,
    getEnv: () => undefined,
    platform: {},
  };
  return { sys, written };
}

const createRender = ({ earlyCatch = false, lateCatch = false } = {}) =>
  vi.fn(async (renderOpts: any) => {
    renderOpts.onBeforeFirstFlush?.({ hasCaughtError: earlyCatch });
    await renderOpts.stream.write('<!DOCTYPE html><html q:container="paused">fallback</html>');
    return {
      flushes: 1,
      size: 10,
      isStatic: false,
      timing: {},
      hasCaughtError: earlyCatch || lateCatch,
    };
  });

const createLoader = (
  id: string,
  load: () => unknown,
  options: Parameters<typeof routeLoaderQrl>[1] = {}
) =>
  routeLoaderQrl(
    { call: async () => load(), getHash: () => id, getSymbol: () => id } as any,
    options
  );

const throwOnGet = (status: ErrorCodes, message: string) => ({
  default: () => null,
  onGet: (ev: RequestEvent) => {
    throw ev.error(status, message);
  },
});

function renderRoute(
  sys: System,
  render: any,
  routeModule: object = { default: () => null },
  pathname = '/',
  ssgOpts: Partial<SsgHandlerOptions> = {}
) {
  const opts: SsgHandlerOptions = {
    ...ssgOpts,
    outDir: '/out',
    origin: 'https://example.com',
    render,
    qwikRouterConfig: {
      routes: { _I: async () => routeModule },
      serverPlugins: undefined,
      cacheModules: false,
      basePathname: '/',
      fallthrough: false,
    } as any,
  };
  return new Promise<SsgWorkerRenderResult>((resolve, reject) => {
    workerRender(sys, opts, { pathname, params: undefined }, new Set(), resolve, deps).catch(
      reject
    );
  });
}

describe('SSG worker error boundary handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a healthy render writes the page and stays ok', async () => {
    const { sys, written } = createSystem();
    const result = await renderRoute(sys, createRender());

    expect(result.ok).toBe(true);
    expect(result.error).toBeNull();
    expect(result.filePath).toBe('/out/index.html');
    expect(written.get('/out/index.html')?.join('')).toContain('q:container');
  });

  it('a boundary caught before the first flush fails the route', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sys } = createSystem();
    const result = await renderRoute(sys, createRender({ earlyCatch: true }));

    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain('Catch');
    expect(result.filePath).toBeNull();
  });

  it('a boundary caught after the first flush fails the route', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sys } = createSystem();
    const result = await renderRoute(sys, createRender({ lateCatch: true }));

    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain('Catch');
    expect(result.filePath).toBeNull();
  });
});

describe('SSG worker route failures', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a ServerError fails the route', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sys, written } = createSystem();
    const render = vi.fn(async () => {
      throw new ServerError(404, 'No such page');
    });

    const result = await renderRoute(sys, render);

    expect(result.ok).toBe(false);
    expect(result.error?.message).toBe('No such page');
    expect(written.size).toBe(0);
  });

  it('a malformed URL fails the route', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sys, written } = createSystem();
    const render = createRender();

    const result = await renderRoute(sys, render, undefined, '//x//');

    expect(result.ok).toBe(false);
    expect(result.error?.message).toBe('Resource Not Found');
    expect(render).not.toHaveBeenCalled();
    expect(written.size).toBe(0);
  });

  it('a redirect writes nothing and is not an error', async () => {
    const { sys, written } = createSystem();

    const result = await renderRoute(sys, createRender(), {
      default: () => null,
      onGet: (ev: any) => {
        throw ev.redirect(302, '/elsewhere');
      },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBeNull();
    expect(written.size).toBe(0);
  });
});

describe('SSG worker status handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fails the route when it renders a 5xx error page', async () => {
    const { sys } = createSystem();
    const result = await renderRoute(sys, createRender(), throwOnGet(503, 'upstream down'));

    expect(result.ok).toBe(false);
    expect(result.error?.message).toContain('503');
    expect(result.error?.message).toContain('upstream down');
    expect(result.filePath).toBeNull();
  });

  it("reports a loader's thrown error instead of its generic 500 status", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sys } = createSystem();
    const useData = createLoader('data', () => {
      throw new Error('db down');
    });
    const result = await renderRoute(sys, createRender(), { default: () => null, useData });

    expect(result.ok).toBe(false);
    expect(result.error?.message).toBe('db down');
  });

  it('skips a route that returns a 404 without failing it', async () => {
    const { sys } = createSystem();
    const result = await renderRoute(sys, createRender(), throwOnGet(404, 'missing'));

    expect(result.ok).toBe(false);
    expect(result.error).toBeNull();
    expect(result.filePath).toBeNull();
  });
});

describe('SSG worker output files', () => {
  beforeEach(() => {
    fileEvents.length = 0;
  });

  it('tells the pool about the page file before writing it', async () => {
    const { sys } = createSystem();
    await renderRoute(sys, createRender());

    expect(fileEvents).toEqual([
      'announce /out/index.html',
      'write /out/index.html',
      'announce /out/q-route.json',
      'write /out/q-route.json',
    ]);
  });

  it("writes the page's route check beside it: / gets /out/q-route.json holding { p: '/' }", async () => {
    const { sys, written } = createSystem();
    await renderRoute(sys, createRender());

    expect(JSON.parse(written.get('/out/q-route.json')!.join(''))).toEqual({ p: '/' });
  });

  it("writes no route check when the page's HTML is not written: emitHtml false writes nothing for a page without loaders", async () => {
    const { sys, written } = createSystem();
    await renderRoute(sys, createRender(), undefined, '/', { emitHtml: false });

    expect([...written.keys()]).toEqual([]);
  });

  it.each([
    { mode: 'renderToStream', render: renderToStream },
    { mode: 'renderToString', render: renderToString },
  ])('writes immutable loader data with the page manifest hash using $mode', async ({ render }) => {
    const { sys, written } = createSystem();
    const useData = createLoader('data', () => 'value', { cacheControl: 'immutable' });

    const result = await renderRoute(
      sys,
      (options: RenderToStreamOptions) =>
        render('Static page', {
          ...options,
          manifest: { manifestHash: 'build-hash', mapping: {} },
        }),
      { default: () => null, useData }
    );

    expect(result.ok).toBe(true);
    expect(written.get('/out/index.html')?.join('')).toContain('q:manifest-hash="build-hash"');
    expect([...written.keys()]).toEqual([
      '/out/index.html',
      '/out/q-loader-data.build-hash.json',
      '/out/q-route.json',
    ]);
  });

  it('tells the pool about loader data files before writing them', async () => {
    const { sys } = createSystem();
    const useData = createLoader('data', () => 'value', { cacheControl: 'immutable' });
    await renderRoute(sys, createRender(), { default: () => null, useData });

    expect(fileEvents).toEqual([
      'announce /out/index.html',
      'write /out/index.html',
      'announce /out/q-loader-data.dev.json',
      'write /out/q-loader-data.dev.json',
      'announce /out/q-route.json',
      'write /out/q-route.json',
    ]);
  });
});
