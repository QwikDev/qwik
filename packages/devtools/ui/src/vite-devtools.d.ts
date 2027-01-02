import '@vitejs/devtools-kit';
import { QRL_CHUNKS_RPC, type QrlChunk } from '@qwik.dev/devtools/kit';

declare module '@vitejs/devtools-kit' {
  interface DevToolsRpcServerFunctions {
    [QRL_CHUNKS_RPC]: () => QrlChunk[];
  }
}
