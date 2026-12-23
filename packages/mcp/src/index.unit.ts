import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { qwikMcp } from './index';
import { isLoopback } from './access';
import { transformComponentFile } from '../../devtools/plugin/src/transforms/component-transform';

const component =
  "import { component$, useSignal } from '@qwik.dev/core'; export default component$(() => { const count = useSignal(0); return <p>{count.value}</p>; });";

/** Runs configureServer against the smallest Vite surface it touches. */
const configureServer = (
  httpServer: object | null = { once() {} },
  serverConfig: Record<string, unknown> = {},
  root = process.cwd()
) => {
  const plugin = qwikMcp();
  const logs: string[] = [];
  const log = (message: string) => logs.push(message);
  const handlers = new Map<string, (...args: unknown[]) => void>();
  (plugin.configureServer as (vite: object) => void)({
    httpServer,
    config: { root, base: '/', server: serverConfig, logger: { info: log, warn: log } },
    ws: {
      on: (event: string, handler: (...args: unknown[]) => void) => handlers.set(event, handler),
    },
  });
  const emit = (event: string, ...args: unknown[]) => handlers.get(event)?.(...args);
  return { plugin, logs, handlers, emit };
};

test('internal endpoint addresses are restricted to loopback', () => {
  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    expect(isLoopback(address)).toBe(true);
  }
  for (const address of [undefined, '192.168.1.2', '0.0.0.0', '::', '127.0.0.1.evil']) {
    expect(isLoopback(address)).toBe(false);
  }
});

test('stays off under Vitest: middleware mode or HMR off logs one line and changes nothing', () => {
  const middlewareMode = configureServer(null);
  const hmrOff = configureServer({ once() {} }, { hmr: false });
  for (const { plugin, logs, handlers } of [middlewareMode, hmrOff]) {
    expect(logs).toEqual([expect.stringContaining('qwikMcp is off')]);
    expect([...handlers.keys()]).toEqual([]);
    const transform = plugin.transform as (code: string, id: string) => unknown;
    expect(transform(component, '/src/root.tsx')).toBeUndefined();
    expect((plugin.transformIndexHtml as () => unknown)()).toBeUndefined();
  }
});

test('starts on an https Vite server: server.https set listens for pages and logs nothing', () => {
  const { logs, handlers } = configureServer({ once() {} }, { https: {} });
  expect(logs).toEqual([]);
  expect([...handlers.keys()]).toContain('qwik:mcp:page');
});

test('MCP and DevTools reuse a single component collector', () => {
  const plugin = qwikMcp();
  const transform = plugin.transform as (code: string, id: string) => { code: string };
  const result = transform(component, '/src/root.tsx');
  expect(transformComponentFile(result.code, '/src/root.tsx')).toBe(result.code);
  expect((result.code.match(/const collecthook/g) ?? []).length).toBe(1);
});

describe('page registration', () => {
  /** Opens an HMR connection from `remoteAddress` and returns its client. */
  const connect = (emit: (event: string, ...args: unknown[]) => void, remoteAddress: string) => {
    const client = { socket: { once: vi.fn() } };
    emit('connection', client.socket, { socket: { remoteAddress } });
    return client;
  };

  test('warns once per address about a page off loopback: two pages from 192.168.1.20 log one warning naming that address', () => {
    const { logs, emit } = configureServer();
    const remote = connect(emit, '192.168.1.20');
    emit('qwik:mcp:page', { pageId: 'home', url: 'http://192.168.1.20:5173/' }, remote);
    emit('qwik:mcp:page', { pageId: 'about', url: 'http://192.168.1.20:5173/about' }, remote);
    expect(logs).toEqual([expect.stringContaining('connected from 192.168.1.20:')]);
  });

  test('names the connection address, not the page url: a page from 192.168.1.20 claiming a long spoofed url with a token logs only the address', () => {
    const { logs, emit } = configureServer();
    const remote = connect(emit, '192.168.1.20');
    const url = `http://${'spoofed'.repeat(1000)}.example/reset?token=secret#\u001b[2J`;
    emit('qwik:mcp:page', { pageId: 'reset', url }, remote);
    expect(logs).toEqual([expect.stringContaining('192.168.1.20')]);
    for (const part of ['spoofed', 'reset', 'secret', '\u001b']) {
      expect(logs[0]).not.toContain(part);
    }
  });

  test('caps the warnings from pages off loopback: pages from 60 addresses log 20 warnings', () => {
    const { logs, emit } = configureServer();
    for (let index = 0; index < 60; index++) {
      const remote = connect(emit, `192.168.1.${index}`);
      emit('qwik:mcp:page', { pageId: `p${index}`, url: 'http://192.168.1.20:5173/' }, remote);
    }
    expect(logs).toHaveLength(20);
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
    const { logs, emit } = configureServer();
    const local = connect(emit, '127.0.0.1');
    emit('qwik:mcp:page', { pageId: 'local', url: 'http://127.0.0.1:5173/' }, local);
    expect(logs).toEqual([]);
  });

  test("tells the agent about ignored pages: with only a page from 192.168.1.20, inspect_page fails naming that address and the control endpoint's get_project_info reply lists it", async () => {
    const root = await mkdtemp(join(tmpdir(), 'qwik-mcp-'));
    const httpServer = createServer();
    const vite = configureServer(httpServer, {}, root);
    try {
      await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
      const directory = join(root, 'node_modules/.cache/qwik-mcp');
      const discovery = await vi.waitFor(async () => {
        const [file] = await readdir(directory);
        return JSON.parse(await readFile(join(directory, file), 'utf8'));
      });
      const remote = connect(vite.emit, '192.168.1.20');
      vite.emit('qwik:mcp:page', { pageId: 'home', url: 'http://192.168.1.20:5173/' }, remote);
      const call = async (name: string) => {
        const response = await fetch(discovery.url, {
          method: 'POST',
          headers: { authorization: `Bearer ${discovery.token}` },
          body: JSON.stringify({ name, args: {} }),
        });
        return response.json();
      };
      expect((await call('inspect_page')).error).toMatch(/^No connected page\..*192\.168\.1\.20/);
      expect((await call('get_project_info')).result).toMatchObject({
        ignoredAddresses: ['192.168.1.20'],
      });
    } finally {
      httpServer.close();
      await rm(root, { recursive: true, force: true });
    }
  });
});
