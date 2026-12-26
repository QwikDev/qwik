import type { Plugin, ViteDevServer } from 'vite';

const inspectServers = new WeakSet<ViteDevServer>();

type InspectDevTools = {
  setup(context: { viteServer?: ViteDevServer }): void | Promise<void>;
};

export function trackInspectBackend(plugin: Plugin): Plugin {
  const integration = (plugin as Plugin & { devtools?: InspectDevTools }).devtools;
  if (!integration) {
    return plugin;
  }
  return {
    ...plugin,
    devtools: {
      ...integration,
      async setup(context: { viteServer?: ViteDevServer }) {
        await integration.setup(context);
        if (context.viteServer) {
          inspectServers.add(context.viteServer);
        }
      },
    },
  } as Plugin;
}

export function getInspectPath(server: ViteDevServer): string | null {
  const base = server.config.base;
  return inspectServers.has(server) && base.startsWith('/') && !base.startsWith('//')
    ? `${base}.vite-inspect/`
    : null;
}
