import { type ViteDevServer, type ResolvedConfig } from 'vite';
import type { DevQrlSnapshot } from '@qwik.dev/devtools/kit';

export interface ServerContext {
  server: ViteDevServer;
  config: ResolvedConfig;
  getQrlSegments: () => DevQrlSnapshot | null;
}
