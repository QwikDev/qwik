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
  const warnings: string[] = [];
  const handlers = new Map<string, (...args: unknown[]) => void>();
  (qwikMcp().configureServer as (vite: object) => void)({
    httpServer: { once() {} },
    config: {
      root: process.cwd(),
      server: {},
      logger: { warn: (message: string) => warnings.push(message) },
    },
    ws: {
      on: (event: string, handler: (...args: unknown[]) => void) => handlers.set(event, handler),
    },
    middlewares: { use() {} },
  });
  const emit = (event: string, ...args: unknown[]) => handlers.get(event)?.(...args);
  return { warnings, emit };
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

  test('warns once per address about a page off loopback: two pages from 192.168.1.20 log one warning naming that address', () => {
    const { warnings, emit } = configureServer();
    const remote = connect(emit, '192.168.1.20');
    emit('qwik:mcp:page', { pageId: 'home', url: 'http://192.168.1.20:5173/' }, remote);
    emit('qwik:mcp:page', { pageId: 'about', url: 'http://192.168.1.20:5173/about' }, remote);
    expect(warnings).toEqual([expect.stringContaining('connected from 192.168.1.20:')]);
  });

  test('names the connection address, not the page url: a page from 192.168.1.20 claiming a long spoofed url with a token logs only the address', () => {
    const { warnings, emit } = configureServer();
    const remote = connect(emit, '192.168.1.20');
    const url = `http://${'spoofed'.repeat(1000)}.example/reset?token=secret#\u001b[2J`;
    emit('qwik:mcp:page', { pageId: 'reset', url }, remote);
    expect(warnings).toEqual([expect.stringContaining('192.168.1.20')]);
    for (const part of ['spoofed', 'reset', 'secret', '\u001b']) {
      expect(warnings[0]).not.toContain(part);
    }
  });

  test('caps the warnings from pages off loopback: pages from 60 addresses log 20 warnings', () => {
    const { warnings, emit } = configureServer();
    for (let index = 0; index < 60; index++) {
      const remote = connect(emit, `192.168.1.${index}`);
      emit('qwik:mcp:page', { pageId: `p${index}`, url: 'http://192.168.1.20:5173/' }, remote);
    }
    expect(warnings).toHaveLength(20);
  });

  test('ignores a page off loopback: a page from 192.168.1.20 does not register, one from 127.0.0.1 does', () => {
    const { emit } = configureServer();
    const remote = connect(emit, '192.168.1.20');
    const local = connect(emit, '127.0.0.1');
    emit('qwik:mcp:page', { pageId: 'remote', url: 'http://192.168.1.20:5173/' }, remote);
    emit('qwik:mcp:page', { pageId: 'local', url: 'http://127.0.0.1:5173/' }, local);
    expect(remote.socket.once).not.toHaveBeenCalled();
    expect(local.socket.once).toHaveBeenCalledWith('close', expect.any(Function));
  });

  test('stays silent for a loopback page: a page from 127.0.0.1 logs nothing', () => {
    const { warnings, emit } = configureServer();
    const local = connect(emit, '127.0.0.1');
    emit('qwik:mcp:page', { pageId: 'local', url: 'http://127.0.0.1:5173/' }, local);
    expect(warnings).toEqual([]);
  });
});
