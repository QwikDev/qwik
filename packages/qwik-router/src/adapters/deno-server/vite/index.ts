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
          conditions: ['webworker', 'worker'],
        },
        ssr: {
          target: 'webworker',
          noExternal: true,
          external: ['node:async_hooks'],
          // Vite never applies the top-level resolve.conditions to SSR.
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
            external: [/^jsr:/],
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
