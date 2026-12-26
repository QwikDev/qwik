// The Vite host and the iframe client must agree on the dock URL and report RPC.
export const DEVTOOLS_IFRAME = {
  base: '/__qwik_devtools__/',
  icon: 'logos:qwik-icon',
  viewParam: 'view',
  qrlChunks: 'qrl-chunks',
} as const;

export const QRL_CHUNKS_RPC = `qwik-devtools:${DEVTOOLS_IFRAME.qrlChunks}` as const;
