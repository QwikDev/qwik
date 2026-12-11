import qwikLoaderUrl from '@qwik.dev/core/qwikloader.js?url';
import { render } from '@qwik.dev/core';
import { getOrCreateQwikDevtoolsGlobal, QWIK_DEVTOOLS_GLOBAL } from '@qwik.dev/devtools/kit';
import { initializeIframeAppBase } from './devtools/app-base';
import { createIframePageDataSource } from './devtools/page-data-source';
import { QrlChunks } from './features/BuildAnalysis/QrlChunks';
import { QRL_CHUNKS_RPC, type QrlChunk } from './features/BuildAnalysis/qrl-chunks';
import { QwikDevtoolsIframe } from './devtools/QwikDevtoolsIframe';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Qwik DevTools app element is missing.');
}

if (new URLSearchParams(window.location.search).get('view') === 'qrl-chunks') {
  void import('@vitejs/devtools-kit/client')
    .then(async ({ getDevToolsRpcClient }) => {
      const rpc = await getDevToolsRpcClient({ webmcp: false });
      const rows = (await (rpc.call as (name: string) => Promise<unknown>)(
        QRL_CHUNKS_RPC
      )) as QrlChunk[];
      await render(
        app,
        <main class="qwik-devtools">
          <div class="text-foreground mx-auto max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
            <h1 class="mb-4 text-2xl font-semibold">QRL Chunks</h1>
            <QrlChunks report={rows} />
          </div>
        </main>
      );
    })
    .catch(() => {
      app.textContent = 'Unable to load QRL chunks from the build report.';
    });
} else {
  try {
    initializeIframeAppBase(window.location);
    const devtoolsGlobal = getOrCreateQwikDevtoolsGlobal(window);
    devtoolsGlobal[QWIK_DEVTOOLS_GLOBAL.props.pageDataSource] = createIframePageDataSource(window);
    const loader = document.createElement('script');
    loader.src = qwikLoaderUrl;
    loader.onload = () => {
      void render(app, <QwikDevtoolsIframe />).catch((error: unknown) => {
        console.error('[Qwik DevTools] Failed to render the iframe:', error);
        app.textContent = 'Unable to initialize Qwik DevTools.';
      });
    };
    loader.onerror = () => {
      console.error('[Qwik DevTools] Failed to load the Qwik event loader.');
      app.textContent = 'Unable to initialize Qwik DevTools.';
    };
    document.head.appendChild(loader);
  } catch (error) {
    console.error('[Qwik DevTools] Failed to initialize the iframe:', error);
    app.textContent = 'Unable to initialize Qwik DevTools.';
  }
}
