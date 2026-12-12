import { expect, test, vi } from 'vitest';
import { qrlChunksPlugin } from './qrl-chunks';

test('exports only the QRL rows from the current client output', () => {
  const plugin = qrlChunksPlugin();
  const register = vi.fn();
  const context = {
    mode: 'build',
    viteConfig: { base: '/' },
    views: { hostStatic: vi.fn() },
    docks: { register: vi.fn() },
    rpc: { register },
  };
  Reflect.apply(plugin.devtools!.setup, undefined, [context]);
  expect(context.views.hostStatic).toHaveBeenCalledWith('/__qwik_devtools__/', expect.any(String));
  expect(context.docks.register).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'qwik-devtools:qrl-chunks',
      title: 'QRL Chunks',
      icon: 'logos:qwik-icon',
      url: '/__qwik_devtools__/?view=qrl-chunks',
    })
  );
  const collect = plugin.generateBundle;
  if (!collect || typeof collect === 'function') {
    throw new Error('Expected an ordered output hook');
  }
  const output = {
    'q-manifest.json': {
      type: 'asset',
      source: JSON.stringify({
        mapping: { click: 'build/cart.js' },
        symbols: { click: { origin: 'src/cart.tsx' } },
        bundles: { 'build/cart.js': { size: 100 } },
      }),
    },
  };
  Reflect.apply(collect.handler, { environment: { config: { consumer: 'client' } } }, [{}, output]);
  Reflect.apply(collect.handler, { environment: { config: { consumer: 'server' } } }, [{}, {}]);
  expect(register.mock.calls[0][0]).toMatchObject({
    name: 'qwik-devtools:qrl-chunks',
    type: 'static',
  });
  expect(register.mock.calls[0][0].handler()).toEqual([
    { source: 'src/cart.tsx', symbol: 'click', chunk: 'build/cart.js', size: 100 },
  ]);

  Reflect.apply(collect.handler, { environment: { config: { consumer: 'client' } } }, [{}, {}]);
  expect(register.mock.calls[0][0].handler()).toEqual([]);
});
