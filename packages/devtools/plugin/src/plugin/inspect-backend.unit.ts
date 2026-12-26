import { expect, test, vi } from 'vitest';
import type { Plugin, ViteDevServer } from 'vite';
import { getInspectPath, trackInspectBackend } from './inspect-backend';

test('offers Inspect at the app base only after upstream DevTools setup succeeds', async () => {
  const server = { config: { base: '/example/' } } as ViteDevServer;
  const otherServer = { config: { base: '/' } } as ViteDevServer;
  const setup = vi.fn().mockResolvedValue(undefined);
  const original = { name: 'vite-plugin-inspect', devtools: { setup } };
  const plugin = trackInspectBackend(original as Plugin) as unknown as typeof original;

  expect(getInspectPath(server)).toBeNull();
  await plugin.devtools.setup({ viteServer: server });
  expect(setup).toHaveBeenCalledWith({ viteServer: server });
  expect(getInspectPath(server)).toBe('/example/.vite-inspect/');
  expect(getInspectPath(otherServer)).toBeNull();
});

test('does not offer a frame when Vite DevTools setup fails', async () => {
  const server = { config: { base: '/' } } as ViteDevServer;
  const original = {
    name: 'vite-plugin-inspect',
    devtools: { setup: vi.fn().mockRejectedValue(new Error('unavailable')) },
  };
  const plugin = trackInspectBackend(original as Plugin) as unknown as typeof original;

  await expect(plugin.devtools.setup({ viteServer: server })).rejects.toThrow('unavailable');
  expect(getInspectPath(server)).toBeNull();
});
