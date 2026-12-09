import type { SsgRenderOptions } from '../../../ssg';
import { viteAdapter, type ServerAdapterOptions } from '../../shared/vite';

/** @beta */
export function denoServerAdapter(opts: DenoServerAdapterOptions = {}): any {
  const env = process?.env;
  return viteAdapter({
    name: opts.name || 'deno-server',
    origin: env?.ORIGIN ?? env?.URL ?? 'https://yoursitename.qwik.dev',
    ssg: opts.ssg,
    cleanStaticGenerated: true,

    config() {
      return {
        resolve: {
          conditions: ['deno', 'webworker', 'worker'],
        },
        ssr: {
          target: 'webworker',
          noExternal: true,
          external: ['node:async_hooks'],
          // Vite keeps resolve.conditions out of the SSR environment; repeat them here so
          // the above 'deno' condition actually resolves.
          resolve: {
            conditions: [
              'deno',
              'webworker',
              'worker',
              'module',
              'browser',
              'development|production',
            ],
          },
        },
        build: {
          ssr: true,
          target: 'esnext',
          rolldownOptions: {
            output: {
              format: 'es',
            },
          },
        },
        publicDir: false,
      };
    },
  });
}

/** @beta */
export interface DenoServerAdapterOptions extends ServerAdapterOptions {
  name?: string;
}

/** @beta */
export type { SsgRenderOptions };
