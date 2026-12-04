import { describe, expect, test } from 'vitest';
import { qwikMcp } from './index';
import { isLoopback } from './access';
import { transformComponentFile } from '../../devtools/plugin/src/transforms/component-transform';

/** Runs configureServer against the smallest Vite surface it touches. */
const configureServer = (serverConfig: Record<string, unknown>) =>
  (qwikMcp().configureServer as (vite: object) => void)({
    httpServer: { once() {} },
    config: { root: process.cwd(), server: serverConfig },
    ws: { on() {} },
  });

test('internal endpoint addresses are restricted to loopback', () => {
  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    expect(isLoopback(address)).toBe(true);
  }
  for (const address of [undefined, '192.168.1.2', '0.0.0.0', '::', '127.0.0.1.evil']) {
    expect(isLoopback(address)).toBe(false);
  }
});

describe('configureServer', () => {
  test('starts on an https Vite server: server.https set does not throw', () => {
    expect(() => configureServer({ https: {} })).not.toThrow();
  });

  test('needs HMR: hmr false throws an error that names HMR', () => {
    expect(() => configureServer({ hmr: false })).toThrow('HMR');
  });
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
