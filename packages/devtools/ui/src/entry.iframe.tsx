import qwikLoaderUrl from '@qwik.dev/core/qwikloader.js?url';
import { render } from '@qwik.dev/core';
import { getOrCreateQwikDevtoolsGlobal, QWIK_DEVTOOLS_GLOBAL } from '@qwik.dev/devtools/kit';
import { initializeIframeAppBase } from './devtools/app-base';
import { createIframePageDataSource } from './devtools/page-data-source';
import { QrlChunks } from './features/QrlChunks/QrlChunks';
import { QRL_CHUNKS_RPC, type QrlChunk } from './features/QrlChunks/qrl-chunks';
import { QwikDevtoolsIframe } from './devtools/QwikDevtoolsIframe';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Qwik DevTools app element is missing.');
}

const isReport = new URLSearchParams(window.location.search).get('view') === 'qrl-chunks';
const loader = document.createElement('script');
loader.src = qwikLoaderUrl;
loader.onerror = () => {
  console.error('[Qwik DevTools] Failed to load the Qwik event loader.');
  app.textContent = 'Unable to initialize Qwik DevTools.';
};
loader.onload = async () => {
  try {
    if (isReport) {
      const { getDevToolsRpcClient } = await import('@vitejs/devtools-kit/client');
      const rpc = await getDevToolsRpcClient({ webmcp: false });
      const rows = (await (rpc.call as (name: string) => Promise<unknown>)(
        QRL_CHUNKS_RPC
      )) as QrlChunk[];
      if (!Array.isArray(rows)) {
        throw new Error('Invalid QRL build report.');
      }
      await render(
        app,
        <div class="qwik-devtools">
          <main class="bg-background text-foreground min-h-screen px-5 py-6 sm:px-8 sm:py-8">
            <div class="mx-auto max-w-6xl">
              <h1 class="mb-4 text-2xl font-semibold">QRL Chunks</h1>
              <QrlChunks report={rows} />
            </div>
          </main>
        </div>
      );
      return;
    }

    initializeIframeAppBase(window.location);
    const devtoolsGlobal = getOrCreateQwikDevtoolsGlobal(window);
    devtoolsGlobal[QWIK_DEVTOOLS_GLOBAL.props.pageDataSource] = createIframePageDataSource(window);
    await render(app, <QwikDevtoolsIframe />);
  } catch (error) {
    console.error('[Qwik DevTools] Failed to initialize the iframe:', error);
    app.textContent = isReport
      ? 'Unable to load QRL chunks from the build report.'
      : 'Unable to initialize Qwik DevTools.';
  }
};
document.head.appendChild(loader);
