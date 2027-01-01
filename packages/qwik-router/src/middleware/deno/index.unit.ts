import { afterEach, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { staticPaths } from '../request-handler/static-paths';

vi.mock('@qwik.dev/router/middleware/request-handler', async () => ({
  isStaticPath: (await import('../request-handler/static-paths')).isStaticPath,
  requestHandler: vi.fn(),
  mergeHeadersCookies: vi.fn(),
  _TextEncoderStream_polyfill: globalThis.TextEncoderStream,
}));

vi.mock('https://deno.land/std/path/mod.ts', async () => ({
  ...(await import('node:path')),
  fromFileUrl: (await import('node:url')).fileURLToPath,
}));

import { requestHandler } from '@qwik.dev/router/middleware/request-handler';
import { createQwikRouter } from './index';

describe('createQwikRouter().staticFile', () => {
  afterEach(() => {
    staticPaths.delete('/docs/hello.txt');
    vi.unstubAllGlobals();
  });

  it('opens static files without the base', async () => {
    const open = vi.fn(async () => ({ readable: new Blob(['hello']).stream() }));
    vi.stubGlobal('Deno', { env: { get: () => undefined }, open });
    vi.stubGlobal('__QWIK_ROUTER_BASE_PATHNAME__', '/docs/');
    staticPaths.add('/docs/hello.txt');
    const { staticFile } = createQwikRouter({ render: vi.fn(), static: { root: '/dist' } });

    await staticFile(new Request('http://localhost/docs/hello.txt'));

    expect(open).toHaveBeenCalledWith(join('/dist', 'hello.txt'), { read: true });
  });
});

describe('createQwikRouter().router', () => {
  afterEach(() => {
    vi.mocked(requestHandler).mockReset();
    vi.unstubAllGlobals();
  });

  const handledRequest = async (request: Request) => {
    const { router } = createQwikRouter({ render: vi.fn(), static: { root: '/dist' } });
    await router(request, { remoteAddr: { hostname: '127.0.0.1' } } as any);
    return vi.mocked(requestHandler).mock.calls[0][0].request;
  };

  it('gives the request the ORIGIN origin', async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'https://app.example' } });
    const request = new Request('http://localhost:3000/a?b=1', {
      method: 'POST',
      body: 'c=2',
      headers: { origin: 'https://app.example' },
    });

    const handled = await handledRequest(request);

    expect(handled.url).toBe('https://app.example/a?b=1');
    expect(handled.method).toBe('POST');
    expect(handled.headers.get('origin')).toBe('https://app.example');
    expect(await handled.text()).toBe('c=2');
  });

  it('passes the request through when the origin already matches', async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'https://app.example' } });
    const request = new Request('https://app.example/a');

    expect(await handledRequest(request)).toBe(request);
  });
});
