import { afterEach, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { staticPaths } from '../request-handler/static-paths';

vi.mock('@qwik.dev/router/middleware/request-handler', async () => ({
  isStaticPath: (await import('../request-handler/static-paths')).isStaticPath,
  requestHandler: vi.fn(),
  mergeHeadersCookies: vi.fn(),
  _TextEncoderStream_polyfill: globalThis.TextEncoderStream,
}));

import { requestHandler } from '@qwik.dev/router/middleware/request-handler';
import { createQwikRouter } from './index';

describe('createQwikRouter().staticFile', () => {
  afterEach(() => {
    staticPaths.delete('/docs/hello.txt');
    vi.unstubAllGlobals();
  });

  it('opens static files without the base', async () => {
    const file = vi.fn(() => ({
      exists: async () => true,
      stream: async () => new Blob(['hello']).stream(),
    }));
    vi.stubGlobal('Bun', { env: {}, file });
    vi.stubGlobal('__QWIK_ROUTER_BASE_PATHNAME__', '/docs/');
    staticPaths.add('/docs/hello.txt');
    const { staticFile } = createQwikRouter({ render: vi.fn(), static: { root: '/dist' } });

    await staticFile(new Request('http://localhost/docs/hello.txt'));

    expect(file).toHaveBeenCalledWith(join('/dist', 'hello.txt'));
  });
});

describe('createQwikRouter().router', () => {
  afterEach(() => {
    vi.mocked(requestHandler).mockReset();
    vi.unstubAllGlobals();
  });

  const handledRequest = async (request: Request) => {
    const { router } = createQwikRouter({ render: vi.fn(), static: { root: '/dist' } });
    await router(request);
    return vi.mocked(requestHandler).mock.calls[0][0].request;
  };

  it('gives the request the ORIGIN origin', async () => {
    vi.stubGlobal('Bun', { env: { ORIGIN: 'https://app.example' } });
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
    vi.stubGlobal('Bun', { env: { ORIGIN: 'https://app.example' } });
    const request = new Request('https://app.example/a');

    expect(await handledRequest(request)).toBe(request);
  });
});
