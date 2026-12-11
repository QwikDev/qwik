import { fileURLToPath } from 'node:url';
import type { PluginWithDevTools } from '@vitejs/devtools-kit';
import {
  QRL_CHUNKS_RPC,
  readQrlChunks,
  type QrlChunk,
} from '../../../ui/src/features/BuildAnalysis/qrl-chunks';

export function qrlChunksPlugin(): PluginWithDevTools {
  let enabled = false;
  let rows: QrlChunk[] = [];

  return {
    name: 'vite-plugin-qwik-devtools-qrl-chunks',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      sequential: true,
      handler(_, output) {
        if (!enabled || this.environment.config.consumer !== 'client') {
          return;
        }
        const manifest = output['q-manifest.json'];
        rows =
          manifest?.type === 'asset'
            ? readQrlChunks(
                typeof manifest.source === 'string'
                  ? manifest.source
                  : new TextDecoder().decode(manifest.source)
              )
            : [];
      },
    },
    devtools: {
      capabilities: { dev: false, build: true },
      setup(ctx) {
        if (ctx.mode !== 'build') {
          return;
        }
        ctx.views.hostStatic(
          '/__qwik_devtools__/',
          fileURLToPath(new URL('../client/', import.meta.url))
        );
        ctx.docks.register({
          id: 'qwik-devtools:qrl-chunks',
          title: 'QRL Chunks',
          icon: 'logos:qwik-icon',
          type: 'iframe',
          url: '/__qwik_devtools__/?view=qrl-chunks',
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
