import { _createQRL, _jsxSorted } from '@qwik.dev/core/internal';
import { createDocument } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { preloaderPost, preloaderPre } from './preload-impl';
import { ssrCreateContainer } from './ssr-container';
import { StreamHandler } from './ssr-stream-handler';
import type { RenderToStreamOptions } from './types';

vi.hoisted(() => {
  vi.stubGlobal('QWIK_LOADER_DEFAULT_MINIFIED', 'min');
  vi.stubGlobal('QWIK_LOADER_DEFAULT_DEBUG', 'debug');
});

const CORE_LINK = '<link rel="modulepreload" href="/build/core.js" fetchpriority="low" :="">';
const ROUTER_LINK =
  '<link rel="modulepreload" href="/build/qwik-router.js" fetchpriority="low" :="">';

const createPage = (
  tagName: string,
  renderOptions: Partial<RenderToStreamOptions> = {},
  buildBase = '/build/'
) => {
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
    buildBase,
    resolvedManifest: {
      mapper: {},
      injections: [],
      manifest: {
        manifestHash: 'manifest-hash',
        mapping: {},
        preloader: 'preloader.js',
        bundleGraphAsset: 'assets/bundle-graph.json',
        bundleGraph: ['core.js', 'qwik-router.js', 0, 'handler.js', -2, 0],
        qwikLoader: 'qwikloader.js',
        core: 'core.js',
        eagerBundles: ['qwik-router.js'],
      },
    } as any,
    renderOptions: options,
  }) as any;
  const openElement = (name: string, attrs: Record<string, string> | null = null) =>
    container.openElement(name, null, attrs);
  const closeElement = () => container.closeElement();
  const sent = () => chunks.join('');
  return { container, streamHandler, options, sent, openElement, closeElement };
};

const createDocumentPage = (renderOptions?: Partial<RenderToStreamOptions>, buildBase?: string) => {
  const page = createPage('html', renderOptions, buildBase);
  page.container.openContainer();
  page.openElement('head');
  preloaderPre(page.container, renderOptions?.preloader);
  page.openElement('link', { rel: 'stylesheet', href: '/app.css' });
  page.closeElement();
  page.closeElement();
  page.openElement('body');
  return page;
};

describe("modulepreloads for core and the page's eager bundles", () => {
  it('a document links core and its eager bundles in the head, above the stylesheet: core.js and qwik-router.js come before /app.css', () => {
    const { streamHandler, sent } = createDocumentPage();

    streamHandler.flush();

    const html = sent();
    const stylesheet = html.indexOf('href="/app.css"');
    expect(html.indexOf(CORE_LINK + ROUTER_LINK)).toBeGreaterThan(0);
    expect(html.indexOf(CORE_LINK)).toBeLessThan(stylesheet);
    expect(stylesheet).toBeLessThan(html.indexOf('</head>'));
  });

  it("keeps the head's markup whole: a browser reads preloader.js, core.js and qwik-router.js as modulepreloads in <head>, then the stylesheet", () => {
    const { streamHandler, sent } = createDocumentPage();

    streamHandler.flush();

    const document = createDocument({ html: sent() });
    const links = Array.from(document.head.querySelectorAll('link'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/build/preloader.js',
      '/assets/bundle-graph.json',
      '/build/core.js',
      '/build/qwik-router.js',
      '/app.css',
    ]);
  });

  it('a container that isn\'t a document links core at its first element: a "div" container starts with core.js\'s <link>', () => {
    const { container, streamHandler, sent, openElement, closeElement } = createPage('div');
    container.openContainer();
    preloaderPre(container, undefined);
    openElement('p');
    closeElement();

    streamHandler.flush();

    const html = sent();
    expect(html.indexOf(CORE_LINK)).toBeGreaterThan(0);
    expect(html.indexOf(CORE_LINK)).toBeLessThan(html.indexOf('<p'));
  });

  it('a container that isn\'t a document gets its loader tags before its first element: a "div" container with a <p> has the qwikloader <link> outside the <p>', async () => {
    const { container, streamHandler, sent } = createPage('div');

    await container.render(_jsxSorted('p', null, null, 'hello', 0, null));
    streamHandler.flush();

    const html = sent();
    const link = html.indexOf('<link rel="modulepreload" href="/build/qwikloader.js"');
    expect(link).toBeGreaterThan(0);
    expect(link).toBeLessThan(html.indexOf('<p'));
  });

  it('a table container falls back to the bottom loader: a "table" container with a <tbody> has no top <link> and gets the inline qwikloader', async () => {
    const { container, streamHandler, sent } = createPage('table');
    container.serializationCtx.$eventQrls$.add(_createQRL('handler.js', 's_click', () => 0));

    await container.render(_jsxSorted('tbody', null, null, null, 0, null));
    streamHandler.flush();

    const html = sent();
    const loader = html.indexOf('id="qwikloader"');
    expect(html).not.toContain('<link rel="modulepreload" href="/build/qwikloader.js"');
    expect(loader).toBeGreaterThan(html.indexOf('<tbody'));
    expect(loader).toBeLessThan(html.indexOf('</table>'));
  });

  it('direct streaming links core in the head too: strategy "direct" gives core.js\'s <link> before </head>', () => {
    const { sent } = createDocumentPage({ streaming: { inOrder: { strategy: 'direct' } } });

    const html = sent();
    expect(html.indexOf(CORE_LINK)).toBeGreaterThan(0);
    expect(html.indexOf(CORE_LINK)).toBeLessThan(html.indexOf('</head>'));
  });

  it('a page with a handler has no script that adds a <link>: a button with a click handler gives none', () => {
    const { container, streamHandler, options, sent, openElement, closeElement } =
      createDocumentPage();
    container.serializationCtx.$eventQrls$.add(_createQRL('handler.js', 's_click', () => 0));
    openElement('button');
    closeElement();

    preloaderPost(container, options);
    streamHandler.flush();

    expect(sent()).toContain('p(["handler.js"])');
    expect(sent()).not.toContain('createElement');
  });

  it('escapes the build base in core\'s link: a base of /a"<b>/ gives href="/a&quot;&lt;b&gt;/core.js"', () => {
    const { streamHandler, sent } = createDocumentPage(undefined, '/a"<b>/');

    streamHandler.flush();

    expect(sent()).toContain('href="/a&quot;&lt;b&gt;/core.js"');
    expect(sent()).not.toContain('/a"<b>/core.js');
  });

  it('links nothing with the preloader off: preloader: false gives a page that never names core.js', () => {
    const { streamHandler, sent } = createDocumentPage({ preloader: false });

    streamHandler.flush();

    expect(sent()).not.toContain('core.js');
  });
});
