import {
  component$,
  getDomContainer,
  getPlatform,
  inlinedQrl,
  setPlatform,
  Slot,
  useLexicalScope,
  useSignal,
} from '@qwik.dev/core';
import { _createQRL } from '@qwik.dev/core/internal';
import { renderToString } from '@qwik.dev/core/server';
import { createDocument, emulateExecutionOfQwikFuncs, trigger } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { whenContainerDataReady } from '../core/client/dom-container';
import { preloaderPre, preloadHandlerBundles } from './preload-impl';
import { ssrCreateContainer } from './ssr-container';
import { StreamHandler } from './ssr-stream-handler';
import type { RenderToStreamOptions } from './types';

vi.hoisted(() => {
  vi.stubGlobal('QWIK_LOADER_DEFAULT_MINIFIED', 'min');
  vi.stubGlobal('QWIK_LOADER_DEFAULT_DEBUG', 'debug');
});

const CORE_LINK = '<link rel="modulepreload" href="/build/core.js" fetchpriority="low">';
const RUN_LINK = '<link rel="modulepreload" href="/build/run.js" fetchpriority="low">';
const LINKS_SCRIPT = '["core.js","run.js"].map(';

const createPage = (tagName: string, renderOptions: Partial<RenderToStreamOptions> = {}) => {
  const chunks: string[] = [];
  const options = {
    stream: { write: (chunk: string) => void chunks.push(chunk) },
    ...renderOptions,
  } as RenderToStreamOptions;
  const timing = { firstFlush: 0, render: 0, snapshot: 0 };
  const streamHandler = new StreamHandler(options, timing);
  const container = ssrCreateContainer({
    tagName,
    writer: streamHandler.stream,
    streamHandler,
    timing,
    buildBase: '/build/',
    resolvedManifest: {
      mapper: {},
      injections: [],
      manifest: {
        manifestHash: 'manifest-hash',
        mapping: {},
        preloader: 'preloader.js',
        bundleGraphAsset: 'assets/bundle-graph.json',
        bundleGraph: ['run.js', -3, 3, 'core.js'],
      },
    } as any,
    renderOptions: options,
  }) as any;
  const openElement = (name: string, attrs: Record<string, string> | null = null) =>
    container.openElement(name, null, attrs);
  const closeElement = () => container.closeElement();
  const writeButtonWithAHandler = () => {
    const runQrl = _createQRL('run.js', 's_run', () => 0);
    container.serializationCtx.$coreHandlerQrls$.set(runQrl.$hash$, runQrl);
    preloadHandlerBundles(container, options.preloader);
    openElement('button');
    closeElement();
  };
  const sent = () => chunks.join('');
  return {
    container,
    streamHandler,
    chunks,
    sent,
    openElement,
    closeElement,
    writeButtonWithAHandler,
  };
};

const createDocumentPage = (renderOptions?: Partial<RenderToStreamOptions>) => {
  const page = createPage('html', renderOptions);
  page.container.openContainer();
  page.openElement('head');
  preloaderPre(page.container, renderOptions?.preloader);
  page.openElement('link', { rel: 'stylesheet', href: '/app.css' });
  page.closeElement();
  page.closeElement();
  page.openElement('body');
  return page;
};

describe("modulepreloads for core, its handlers' bundles and eager preloads", () => {
  describe('a document whose handler is written before the first chunk goes out', () => {
    it('links them in the head, above the stylesheet: a page with a handler has core.js and run.js as <link>s before /app.css', () => {
      const { streamHandler, chunks, writeButtonWithAHandler } = createDocumentPage();

      writeButtonWithAHandler();
      streamHandler.flush();

      const [firstChunk] = chunks;
      const stylesheet = firstChunk.indexOf('href="/app.css"');
      expect(firstChunk.indexOf(CORE_LINK + RUN_LINK)).toBeGreaterThan(0);
      expect(firstChunk.indexOf(CORE_LINK)).toBeLessThan(stylesheet);
      expect(stylesheet).toBeLessThan(firstChunk.indexOf('</head>'));
    });

    it("keeps the head's markup whole: a browser reads preloader.js, core.js and run.js as modulepreloads in <head>, then the stylesheet", () => {
      const { streamHandler, sent, writeButtonWithAHandler } = createDocumentPage();

      writeButtonWithAHandler();
      streamHandler.flush();

      const document = createDocument({ html: sent() });
      const links = Array.from(document.head.querySelectorAll('link'));
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '/build/preloader.js',
        '/assets/bundle-graph.json',
        '/build/core.js',
        '/build/run.js',
        '/app.css',
      ]);
      expect(document.body.querySelectorAll('button')).toHaveLength(1);
    });

    it('writes no script for them: the page has no script that creates the core.js and run.js links', () => {
      const { streamHandler, sent, writeButtonWithAHandler } = createDocumentPage();

      writeButtonWithAHandler();
      streamHandler.flush();

      expect(sent()).not.toContain(LINKS_SCRIPT);
    });

    it('links each bundle once: two handlers written before the first chunk give one core.js <link>', () => {
      const { streamHandler, sent, writeButtonWithAHandler } = createDocumentPage();

      writeButtonWithAHandler();
      writeButtonWithAHandler();
      streamHandler.flush();

      expect(sent().split(CORE_LINK)).toHaveLength(2);
    });
  });

  it('links nothing for a page with no handler: a document with only static markup never names core.js', () => {
    const { streamHandler, sent, openElement, closeElement } = createDocumentPage();

    openElement('p');
    closeElement();
    streamHandler.flush();

    expect(sent()).not.toContain('core.js');
  });

  describe('falls back to a script in the body', () => {
    it('once the first chunk has gone out: a handler written after it gets its links from a script, and the first chunk never names core.js', () => {
      const { streamHandler, chunks, sent, writeButtonWithAHandler } = createDocumentPage();
      streamHandler.flush();
      const [firstChunk] = chunks;

      writeButtonWithAHandler();
      streamHandler.flush();

      expect(firstChunk).not.toContain('core.js');
      expect(sent().slice(firstChunk.length)).toContain(LINKS_SCRIPT);
      expect(sent()).not.toContain(CORE_LINK);
    });

    it('with direct streaming: a handler gets its links from a script', () => {
      const { sent, writeButtonWithAHandler } = createDocumentPage({
        streaming: { inOrder: { strategy: 'direct' } },
      });

      writeButtonWithAHandler();

      expect(sent()).toContain(LINKS_SCRIPT);
      expect(sent()).not.toContain(CORE_LINK);
    });

    it('in a container that isn\'t a document: a handler in a "div" container gets its links from a script', () => {
      const { container, streamHandler, sent, writeButtonWithAHandler } = createPage('div');
      container.openContainer();
      preloaderPre(container, undefined);

      writeButtonWithAHandler();
      streamHandler.flush();

      expect(sent()).toContain(LINKS_SCRIPT);
      expect(sent()).not.toContain(CORE_LINK);
    });
  });

  it('links nothing with the preloader off: preloader: false gives a page that never names core.js', () => {
    const { streamHandler, sent, writeButtonWithAHandler } = createDocumentPage({
      preloader: false,
    });

    writeButtonWithAHandler();
    streamHandler.flush();

    expect(sent()).not.toContain('core.js');
  });

  it('a page resumes with the links in its head: with core.js and run.js linked there, a click on the button still counts from 123 to 124', async () => {
    const Page = component$(() => (
      <>
        <head>
          <title>page</title>
        </head>
        <body>
          <Slot />
        </body>
      </>
    ));
    const Counter = component$(() => {
      const count = useSignal(123);
      return (
        <button
          onClick$={inlinedQrl(
            () => {
              useLexicalScope()[0].value += 1;
            },
            's_click',
            [count]
          )}
        >
          {count.value}
        </button>
      );
    });
    const platform = getPlatform();
    const { html } = await renderToString(
      <Page>
        <Counter />
      </Page>,
      { containerTagName: 'html', qwikLoader: 'never' }
    ).finally(() => setPlatform(platform));
    const withHeadLinks = html.replace(/<head[^>]*>/, (head) => head + CORE_LINK + RUN_LINK);
    const document = createDocument({ html: withHeadLinks });
    emulateExecutionOfQwikFuncs(document);
    const container = getDomContainer(document.documentElement);
    await whenContainerDataReady(container, () => undefined);

    await trigger(container.element, 'button', 'click');

    expect(document.head.querySelectorAll('link[rel=modulepreload]')).toHaveLength(2);
    expect(document.querySelector('button')!.textContent).toBe('124');
  });
});
