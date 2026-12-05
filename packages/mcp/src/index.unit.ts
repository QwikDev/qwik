import { expect, test } from 'vitest';
import { qwikMcp } from './index';
import { isLoopback } from './access';
import { transformComponentFile } from '../../devtools/plugin/src/transforms/component-transform';

const component =
  "import { component$, useSignal } from '@qwik.dev/core'; export default component$(() => { const count = useSignal(0); return <p>{count.value}</p>; });";

/** Runs configureServer against the smallest Vite surface it touches. */
const configureServer = (httpServer: object | null, serverConfig: Record<string, unknown>) => {
  const plugin = qwikMcp();
  const logs: string[] = [];
  const listeners: string[] = [];
  (plugin.configureServer as (vite: object) => void)({
    httpServer,
    config: {
      root: process.cwd(),
      server: serverConfig,
      logger: { info: (message: string) => logs.push(message) },
    },
    ws: { on: (event: string) => listeners.push(event) },
    middlewares: { use: () => listeners.push('middleware') },
  });
  return { plugin, logs, listeners };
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
  const middlewareMode = configureServer(null, {});
  const hmrOff = configureServer({ once() {} }, { hmr: false });
  for (const { plugin, logs, listeners } of [middlewareMode, hmrOff]) {
    expect(logs).toEqual([expect.stringContaining('qwikMcp is off')]);
    expect(listeners).toEqual([]);
    const transform = plugin.transform as (code: string, id: string) => unknown;
    expect(transform(component, '/src/root.tsx')).toBeUndefined();
    expect((plugin.transformIndexHtml as () => unknown)()).toBeUndefined();
  }
});

test('MCP and DevTools reuse a single component collector', () => {
  const plugin = qwikMcp();
  const transform = plugin.transform as (code: string, id: string) => { code: string };
  const result = transform(component, '/src/root.tsx');
  expect(transformComponentFile(result.code, '/src/root.tsx')).toBe(result.code);
  expect((result.code.match(/const collecthook/g) ?? []).length).toBe(1);
});
