import { afterEach, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { staticPaths } from '../request-handler/static-paths';

vi.mock('@qwik.dev/router/middleware/request-handler', async () => ({
  isStaticPath: (await import('../request-handler/static-paths')).isStaticPath,
  requestHandler: vi.fn(),
  mergeHeadersCookies: vi.fn(),
  _TextEncoderStream_polyfill: globalThis.TextEncoderStream,
}));

import { createQwikRouter } from './index';

describe('createQwikRouter().staticFile', () => {
  afterEach(() => {
    staticPaths.delete('/docs/hello.txt');
    staticPaths.delete('/docs/q-route.json');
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

  it.each([
    ['/docs/hello.txt', 'max-age=31536000, immutable'],
    ['/docs/q-route.json', 'no-cache'],
  ])('serves %s with Cache-Control: %s', async (pathname, cacheControl) => {
    vi.stubGlobal('Bun', {
      env: {},
      file: () => ({ exists: async () => true, stream: async () => new Blob(['{}']).stream() }),
    });
    staticPaths.add(pathname);
    const { staticFile } = createQwikRouter({
      render: vi.fn(),
      static: { root: '/dist', cacheControl: 'max-age=31536000, immutable' },
    });

    const response = await staticFile(new Request('http://localhost' + pathname));

    expect(response!.headers.get('Cache-Control')).toBe(cacheControl);
  });
});
