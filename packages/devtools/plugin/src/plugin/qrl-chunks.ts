import { fileURLToPath } from 'node:url';
import type { PluginWithDevTools } from '@vitejs/devtools-kit';
import { DEVTOOLS_IFRAME, QRL_CHUNKS_RPC, type QrlChunk } from '@qwik.dev/devtools/kit';
import { readQrlChunks } from './qrl-manifest';

export function qrlChunksPlugin(): PluginWithDevTools {
  let enabled = false;
  let rows: QrlChunk[] = [];

  return {
    name: 'vite-plugin-qwik-devtools-qrl-chunks',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, output) {
        if (!enabled || this.environment.config.consumer !== 'client') {
          return;
        }
        const manifest = output['q-manifest.json'];
        rows = manifest?.type === 'asset' ? readQrlChunks(manifest.source) : [];
      },
    },
    devtools: {
      capabilities: { dev: false, build: true },
      setup(ctx) {
        if (ctx.mode !== 'build') {
          return;
        }
        const { base, icon, viewParam, qrlChunks } = DEVTOOLS_IFRAME;
        ctx.views.hostStatic(base, fileURLToPath(new URL('../client/', import.meta.url)));
        ctx.docks.register({
          id: QRL_CHUNKS_RPC,
          title: 'QRL Chunks',
          icon,
          type: 'iframe',
          url: `${base}?${viewParam}=${qrlChunks}`,
        });
        ctx.rpc.register({
          name: QRL_CHUNKS_RPC,
          type: 'static',
          jsonSerializable: true,
          handler: () => rows,
        });
        enabled = true;
      },
    },
  };
}
