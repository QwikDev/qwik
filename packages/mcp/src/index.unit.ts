import { describe, expect, test, vi } from 'vitest';
import { qwikMcp } from './index';
import { isLoopback } from './access';
import { transformComponentFile } from '../../devtools/plugin/src/transforms/component-transform';

test('internal endpoint addresses are restricted to loopback', () => {
  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    expect(isLoopback(address)).toBe(true);
  }
  for (const address of [undefined, '192.168.1.2', '0.0.0.0', '::', '127.0.0.1.evil']) {
    expect(isLoopback(address)).toBe(false);
  }
});

test('MCP and DevTools reuse a single component collector', () => {
  const code =
    "import { component$, useSignal } from '@qwik.dev/core'; export default component$(() => { const count = useSignal(0); return <p>{count.value}</p>; });";
  const plugin = qwikMcp();
  const transform = plugin.transform as (code: string, id: string) => { code: string };
  const result = transform(code, '/src/root.tsx');
  expect(transformComponentFile(result.code, '/src/root.tsx')).toBe(result.code);
  expect((result.code.match(/const collecthook/g) ?? []).length).toBe(1);
});

/** Runs configureServer against the smallest Vite surface it touches. */
const configureServer = () => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  (qwikMcp().configureServer as (vite: object) => void)({
    httpServer: { once() {} },
    config: { root: process.cwd(), server: {} },
    ws: {
      on: (event: string, handler: (...args: unknown[]) => void) => handlers.set(event, handler),
    },
    middlewares: { use() {} },
  });
  const emit = (event: string, ...args: unknown[]) => handlers.get(event)?.(...args);
  return { emit };
};

describe('page registration', () => {
  /** Opens an HMR connection from `remoteAddress` and returns its client. */
  const connect = (emit: (event: string, ...args: unknown[]) => void, remoteAddress: string) => {
    const client = { socket: { once: vi.fn() } };
    emit('connection', client.socket, { socket: { remoteAddress } });
    return client;
  };

  test('ignores a page with an oversized url or id: an 8,193-character url or a 201-character id does not register', () => {
    const { emit } = configureServer();
    const longUrl = connect(emit, '127.0.0.1');
    const longId = connect(emit, '127.0.0.1');
    const page = connect(emit, '127.0.0.1');
    const url = 'http://127.0.0.1:5173/';
    emit(
      'qwik:mcp:page',
      { pageId: 'long-url', url: url + 'a'.repeat(8193 - url.length) },
      longUrl
    );
    emit('qwik:mcp:page', { pageId: 'a'.repeat(201), url }, longId);
    emit(
      'qwik:mcp:page',
      { pageId: 'a'.repeat(200), url: url + 'a'.repeat(8192 - url.length) },
      page
    );
    // Registering a page subscribes to its socket's close.
    expect(longUrl.socket.once).not.toHaveBeenCalled();
    expect(longId.socket.once).not.toHaveBeenCalled();
    expect(page.socket.once).toHaveBeenCalledWith('close', expect.any(Function));
  });
});
