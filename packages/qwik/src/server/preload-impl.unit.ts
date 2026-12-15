import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';

const createContainer = (
  buildBase = '/',
  graphSlices?: {
    files?: Record<string, string>;
    baseRoots?: string[];
    preloadGraph?: string[];
    preloadLinkedGraph?: string[];
    bundleGraph?: (string | number)[];
  }
) => {
  const elements: { tagName: string; attrs: Record<string, string> }[] = [];
  let scriptContent = '';
  let scriptAttrs: Record<string, string> = {};

  const container = {
    $buildBase$: buildBase,
    resolvedManifest: {
      manifest: {
        preloader: 'preloader.js',
        bundleGraphAsset: 'assets/bundle-graph.json',
        bundleGraphSlices: graphSlices && {
          base: 'assets/bundle-graph/base.json',
          files: graphSlices.files ?? {
            'about/': 'assets/bundle-graph/about.json',
            Layout: 'assets/bundle-graph/layout.json',
          },
          baseRoots: graphSlices.baseRoots ?? [],
        },
        bundleGraph: graphSlices?.bundleGraph ?? [
          ...(graphSlices?.preloadGraph ?? []),
          ...(graphSlices?.preloadLinkedGraph ?? []),
        ],
      },
    },
    $serverData$: {
      preloadGraph: graphSlices?.preloadGraph,
      preloadLinkedGraph: new Set(graphSlices?.preloadLinkedGraph),
    },
    serializationCtx: {
      $eventQrls$: new Set(),
    },
    openElement(tagName: string, _key: any, attrs: Record<string, string>) {
      elements.push({ tagName, attrs });
    },
    write(content: string) {
      scriptContent += content;
    },
    writeScript(attrs: Record<string, string>, body = '') {
      scriptAttrs = attrs;
      scriptContent += body;
    },
    closeElement() {},
  };

  return {
    container: container as any,
    elements,
    getScriptContent: () => scriptContent,
    getScriptAttrs: () => scriptAttrs,
  };
};

const expectDeferredUntilAfterPaint = (
  script: string,
  shouldFetch: boolean,
  supportsIdleCallback = true
) => {
  const fetch = vi.fn(() => Promise.resolve({ ok: true }));
  const importModule = vi.fn(() => Promise.resolve({ l: vi.fn(), p: vi.fn() }));
  const idleCallbacks: (() => void)[] = [];
  const requestIdleCallback = vi.fn((callback: () => void) => {
    idleCallbacks.push(callback);
  });
  const timers: (() => void)[] = [];
  const setTimeout = vi.fn((callback: () => void) => {
    timers.push(callback);
  });
  const animationFrames: (() => void)[] = [];
  const requestAnimationFrame = vi.fn((callback: () => void) => {
    animationFrames.push(callback);
  });
  let onLoad: (() => void) | undefined;
  const window = {
    addEventListener: vi.fn((event: string, callback: () => void) => {
      if (event === 'load') {
        onLoad = callback;
      }
    }),
  };
  // eslint-disable-next-line no-new-func
  const runScript = new Function(
    'window',
    'requestAnimationFrame',
    'requestIdleCallback',
    'setTimeout',
    'fetch',
    'importModule',
    script.replaceAll('import(', 'importModule(')
  );

  runScript(
    window,
    requestAnimationFrame,
    supportsIdleCallback ? requestIdleCallback : undefined,
    setTimeout,
    fetch,
    importModule
  );

  expect(fetch).not.toHaveBeenCalled();
  expect(importModule).not.toHaveBeenCalled();
  expect(onLoad).toBeTypeOf('function');

  onLoad!();

  expect(requestAnimationFrame).toHaveBeenCalledOnce();
  expect(requestIdleCallback).not.toHaveBeenCalled();
  animationFrames.shift()!();

  expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
  expect(requestIdleCallback).not.toHaveBeenCalled();
  animationFrames.shift()!();

  if (supportsIdleCallback) {
    expect(requestIdleCallback).toHaveBeenCalledOnce();
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 1000 });
    expect(setTimeout).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(importModule).not.toHaveBeenCalled();
    idleCallbacks.shift()!();
  } else {
    expect(animationFrames).toHaveLength(1);
    animationFrames.shift()!();
    expect(setTimeout).toHaveBeenCalledOnce();
    expect(setTimeout).toHaveBeenCalledWith(expect.any(Function));
    timers.shift()!();
  }

  expect(importModule).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledTimes(shouldFetch ? 1 : 0);
};

const runStartScript = (
  script: string,
  failingThenWorkingFetch?: ReturnType<typeof vi.fn>,
  linkedGraphs?: Record<string, (string | number)[]>
) => {
  const graph = Promise.resolve({ ok: true });
  const fetch = failingThenWorkingFetch ?? vi.fn(() => graph);
  const l = vi.fn();
  const pendingImports: (() => void)[] = [];
  const importModule = vi.fn(
    () => new Promise<{ l: typeof l }>((resolve) => pendingImports.push(() => resolve({ l })))
  );
  const scheduled: (() => void)[] = [];
  const schedule = (callback: () => void) => scheduled.push(callback);
  let onLoad!: () => void;
  const window: {
    qPreloadStart?: () => void;
    qPreloadGraph?: Record<string, (string | number)[]>;
    addEventListener: unknown;
  } = {
    qPreloadGraph: linkedGraphs,
    addEventListener: (_eventName: string, callback: () => void) => (onLoad = callback),
  };
  // eslint-disable-next-line no-new-func
  new Function(
    'window',
    'requestAnimationFrame',
    'requestIdleCallback',
    'fetch',
    'importModule',
    script.replaceAll('import(', 'importModule(')
  )(window, schedule, schedule, fetch, importModule);

  return {
    graph,
    fetch,
    importModule,
    l,
    start: () => window.qPreloadStart!(),
    loadThenTwoFramesThenIdle: () => {
      onLoad();
      while (scheduled.length) {
        scheduled.shift()!();
      }
    },
    finishImports: async () => {
      while (pendingImports.length) {
        pendingImports.shift()!();
      }
      await Promise.resolve();
      await Promise.resolve();
    },
  };
};

describe('preloader', () => {
  afterEach(() => {
    vi.doUnmock('./qwik-copy');
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('does not emit preloader assets or scripts in dev mode', async () => {
    vi.stubEnv('DEV', true);
    vi.doMock('./qwik-copy', () => ({
      initPreloader: vi.fn(),
      qTest: false,
    }));
    vi.resetModules();

    const { container, elements, getScriptContent } = createContainer();
    const { preloaderPost, preloaderPre } = await import('./preload-impl');

    preloaderPre(container, {});
    preloaderPost(container, { preloader: {} } as any);

    expect(elements).toEqual([]);
    expect(getScriptContent()).toBe('');
  });

  describe('the script that starts the preloader', () => {
    it('starts the preloader after page paint during idle time', async () => {
      const { container, elements, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, { maxIdlePreloads: 1 });

      expect(elements).toEqual([
        {
          tagName: 'link',
          attrs: { rel: 'modulepreload', href: '/preloader.js', fetchpriority: 'low' },
        },
        {
          tagName: 'link',
          attrs: {
            rel: 'preload',
            href: '/assets/bundle-graph.json',
            as: 'fetch',
            crossorigin: 'anonymous',
            fetchpriority: 'low',
          },
        },
      ]);

      expectDeferredUntilAfterPaint(getScriptContent(), true);
    });

    it('links the preloader chunk and the bundle graph at low priority: both <link>s in the head carry fetchpriority="low"', async () => {
      const { container, elements } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});

      expect(elements.map((element) => element.attrs.fetchpriority)).toEqual(['low', 'low']);
    });

    it.each([0, 1, 25])('passes a speculative preload limit of %s to the client', async (limit) => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, { maxIdlePreloads: limit });

      expect(getScriptContent()).toContain(`{P:${limit}}`);
    });

    it('falls back to the next paint without a fixed delay', async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});

      expectDeferredUntilAfterPaint(getScriptContent(), true, false);
    });

    it('nothing starts before a user event or load: the script alone makes no fetch and no import', async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent());

      expect(page.fetch).not.toHaveBeenCalled();
      expect(page.importModule).not.toHaveBeenCalled();
    });

    it("a start before load holds speculative preloads: qPreloadStart() calls l('/', graph, {P:0})", async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent());
      page.start();
      await page.finishImports();

      expect(page.l.mock.calls).toEqual([['/', page.graph, { P: 0 }]]);
    });

    it('load lets speculative preloads go: with no maxIdlePreloads option, l is called with {P:25} after load, two frames and idle time', async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent());
      page.loadThenTwoFramesThenIdle();
      await page.finishImports();

      expect(page.l.mock.calls).toEqual([['/', page.graph, { P: 25 }]]);
    });

    it('an undefined limit means the default: maxIdlePreloads: undefined calls l with {P:25} after load', async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, { maxIdlePreloads: undefined });
      const page = runStartScript(getScriptContent());
      page.loadThenTwoFramesThenIdle();
      await page.finishImports();

      expect(page.l.mock.calls).toEqual([['/', page.graph, { P: 25 }]]);
    });

    it('a limit of 0 stays 0: maxIdlePreloads: 0 calls l with {P:0} after load', async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, { maxIdlePreloads: 0 });
      const page = runStartScript(getScriptContent());
      page.loadThenTwoFramesThenIdle();
      await page.finishImports();

      expect(page.l.mock.calls).toEqual([['/', page.graph, { P: 0 }]]);
    });

    it("a start still pending at load can't hold speculative preloads again: qPreloadStart() resolved after load calls l with {P:25}", async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent());
      page.start();
      page.loadThenTwoFramesThenIdle();
      await page.finishImports();

      expect(page.l.mock.calls).toEqual([
        ['/', page.graph, { P: 25 }],
        ['/', page.graph, { P: 25 }],
      ]);
    });

    it('the bundle graph is fetched once: qPreloadStart() twice, then load, makes one fetch', async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent());
      page.start();
      page.start();
      page.loadThenTwoFramesThenIdle();

      expect(page.fetch).toHaveBeenCalledOnce();
    });

    it("a failed early bundle graph fetch is tried again at load: qPreloadStart()'s fetch rejects, then load fetches again and passes the new request to l", async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');
      const retried = Promise.resolve({ ok: true });
      const fetch = vi
        .fn()
        .mockReturnValueOnce(Promise.reject(new Error('offline')))
        .mockReturnValueOnce(retried);

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent(), fetch);
      page.start();
      await page.finishImports();
      page.loadThenTwoFramesThenIdle();
      await page.finishImports();

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(page.l.mock.calls.at(-1)).toEqual(['/', retried, { P: 25 }]);
    });

    it("an early bundle graph response with an HTTP error is fetched again at load: qPreloadStart()'s fetch gives a 503, then load fetches again and passes the new request to l", async () => {
      const { container, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');
      const retried = Promise.resolve({ ok: true });
      const fetch = vi
        .fn()
        .mockReturnValueOnce(Promise.resolve({ ok: false, status: 503 }))
        .mockReturnValueOnce(retried);

      preloaderPre(container, {});
      const page = runStartScript(getScriptContent(), fetch);
      page.start();
      await page.finishImports();
      page.loadThenTwoFramesThenIdle();
      await page.finishImports();

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(page.l.mock.calls.at(-1)).toEqual(['/', retried, { P: 25 }]);
    });

    it("the script runs while the page is parsed: it has no type and no async attribute, and keeps its nonce 'abc'", async () => {
      const { container, getScriptAttrs } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, {}, 'abc');

      expect(getScriptAttrs()).toEqual({ nonce: 'abc' });
    });

    describe('a build that split its bundle graph', () => {
      const slices = { preloadGraph: ['about/', 'Layout'] };
      const sliceUrls = [
        '/assets/bundle-graph/base.json',
        '/assets/bundle-graph/about.json',
        '/assets/bundle-graph/layout.json',
      ];
      const WHOLE_GRAPH = '/assets/bundle-graph.json';

      const fetchLinksOf = (elements: { attrs: Record<string, string> }[]) =>
        elements.filter((element) => element.attrs.as === 'fetch');

      it("links the page's slices, not the whole graph: preloadGraph ['about/', 'Layout'] links the base, about/ and Layout slices at low priority", async () => {
        const { container, elements } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});
        const fetchLinks = fetchLinksOf(elements);

        expect(fetchLinks.map((element) => element.attrs.href)).toEqual(sliceUrls);
        expect(fetchLinks.every((element) => element.attrs.fetchpriority === 'low')).toBe(true);
      });

      it("hands the preloader every slice and the whole graph's URL: qPreloadStart() fetches the three slices and calls l with {P:0, G:'/assets/bundle-graph.json'}", async () => {
        const { container, getScriptContent } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});
        const page = runStartScript(getScriptContent());
        page.start();
        await page.finishImports();

        expect(page.fetch.mock.calls.map(([url]) => url)).toEqual(sliceUrls);
        expect(page.l.mock.calls).toEqual([['/', expect.any(Promise), { P: 0, G: WHOLE_GRAPH }]]);
        expect(await page.l.mock.calls[0][1]).toHaveLength(4);
      });

      it("keeps the whole graph's URL after load: load calls l with {P:25, G}", async () => {
        const { container, getScriptContent } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});
        const page = runStartScript(getScriptContent());
        page.loadThenTwoFramesThenIdle();
        await page.finishImports();

        expect(page.l.mock.calls[0][2]).toEqual({ P: 25, G: WHOLE_GRAPH });
      });

      it('fetches the slices again at load after one fails early: the first fetch of a slice rejects, and load fetches all three again', async () => {
        const failingThenWorkingFetch = vi
          .fn()
          .mockImplementationOnce(() => Promise.reject(new Error('offline')))
          .mockImplementation(() => Promise.resolve({ ok: true }));
        const { container, getScriptContent } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});
        const page = runStartScript(getScriptContent(), failingThenWorkingFetch);
        page.start();
        await page.finishImports();
        page.loadThenTwoFramesThenIdle();
        await page.finishImports();

        expect(failingThenWorkingFetch).toHaveBeenCalledTimes(6);
      });

      it("hands the preloader the slices that arrived when one fails, even before the preloader loaded: about/'s slice gives a 404, and l still gets the base and Layout responses", async () => {
        const fetch = vi.fn((url: string) =>
          Promise.resolve({ ok: !url.endsWith('about.json'), url })
        );
        const { container, getScriptContent } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});
        const page = runStartScript(getScriptContent(), fetch);
        page.start();
        // The slices settle before the preloader's chunk arrives
        await new Promise((resolve) => setTimeout(resolve));
        await page.finishImports();
        const responses = (await page.l.mock.calls[0][1]) as ({ url: string } | 0)[];

        expect(responses.filter(Boolean).map((response) => response && response.url)).toEqual([
          sliceUrls[0],
          sliceUrls[2],
        ]);
      });

      it("links the whole graph when the build made no slice for a page's key: a route key spelled differently links bundle-graph.json", async () => {
        const { container, elements } = createContainer('/', {
          preloadGraph: ['About/', 'Layout'],
        });
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});

        expect(fetchLinksOf(elements).map((element) => element.attrs.href)).toEqual([WHOLE_GRAPH]);
      });

      it('links the whole graph when the page names no slices: a build with slices and no preloadGraph links bundle-graph.json', async () => {
        const { container, elements } = createContainer('/', {});
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});

        expect(fetchLinksOf(elements).map((element) => element.attrs.href)).toEqual([WHOLE_GRAPH]);
      });

      /** Core.js in base; about/ under Layout; blog.js imports core.js */
      const graphWithBlog = {
        ...slices,
        baseRoots: ['core.js'],
        bundleGraph: [
          'core.js',
          'about.js',
          0,
          'about/',
          -1,
          1,
          'blog.js',
          0,
          'blog/',
          -1,
          6,
          'Layout',
        ],
      };

      it("inlines the graph of the routes the page links, leaving out what base and the page's own slices hold: links to blog/ and Layout inline blog/ and blog.js, and name core.js only", async () => {
        const { container, getScriptContent } = createContainer('/', {
          ...graphWithBlog,
          preloadLinkedGraph: ['blog/', 'Layout'],
        });
        const { preloaderPost } = await import('./preload-impl');

        preloaderPost(container, { preloader: {} } as any);

        expect(getScriptContent()).toBe(
          '(window.qPreloadGraph=window.qPreloadGraph||{})["/"]=["core.js",-5,"blog.js",0,"blog/",-1,2]'
        );
      });

      it("inlines nothing for links the graph doesn't know or the page already loads: links to missing/ and Layout write no graph", async () => {
        const { container, getScriptContent } = createContainer('/', {
          ...graphWithBlog,
          preloadLinkedGraph: ['missing/', 'Layout'],
        });
        const { preloaderPost } = await import('./preload-impl');

        preloaderPost(container, { preloader: {} } as any);

        expect(getScriptContent()).toBe('');
      });

      it("inlines nothing when the linked routes' graph is too large, leaving them to the whole graph: 2,000 linked routes write no graph", async () => {
        const linkedRoutes = Array.from({ length: 2000 }, (_, i) => `route-${i}/`);
        const { container, getScriptContent } = createContainer('/', {
          ...graphWithBlog,
          bundleGraph: [...graphWithBlog.bundleGraph, ...linkedRoutes],
          preloadLinkedGraph: linkedRoutes,
        });
        const { preloaderPost } = await import('./preload-impl');

        preloaderPost(container, { preloader: {} } as any);

        expect(getScriptContent()).toBe('');
      });

      it("hands the inline graph to the preloader with the page's slices: qPreloadStart() fetches the three slices and passes the inline graph after them", async () => {
        const { container, getScriptContent } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');
        const inlineGraph = ['blog/', -1, 2, 'blog.js'];

        preloaderPre(container, {});
        const page = runStartScript(getScriptContent(), undefined, { '/': inlineGraph });
        page.start();
        await page.finishImports();
        const responses = (await page.l.mock.calls[0][1]) as unknown[];

        expect(page.fetch.mock.calls.map(([url]) => url)).toEqual(sliceUrls);
        expect(responses).toHaveLength(4);
        expect(responses[3]).toBe(inlineGraph);
      });

      it("keeps another container's inline graph out: a graph inlined for '/other/' isn't handed to the '/' preloader", async () => {
        const { container, getScriptContent } = createContainer('/', slices);
        const { preloaderPre } = await import('./preload-impl');

        preloaderPre(container, {});
        const page = runStartScript(getScriptContent(), undefined, {
          '/other/': ['blog/', -1, 2, 'blog.js'],
        });
        page.start();
        await page.finishImports();
        const responses = (await page.l.mock.calls[0][1]) as unknown[];

        expect(responses.slice(0, 3)).toHaveLength(3);
        expect(responses[3]).toBe(0);
      });
    });

    it('the preloader turned off defines no start: preloader: false writes no script', async () => {
      const { container, elements, getScriptContent } = createContainer();
      const { preloaderPre } = await import('./preload-impl');

      preloaderPre(container, false);

      expect(elements).toEqual([]);
      expect(getScriptContent()).toBe('');
    });
  });

  it('starts speculative bundle preloads after page paint during idle time', async () => {
    const { container, elements, getScriptContent } = createContainer();
    const { includePreloader } = await import('./preload-impl');

    includePreloader(container, { ssrPreloads: 0 }, ['route.js']);

    expect(elements).toEqual([]);
    expectDeferredUntilAfterPaint(getScriptContent(), false);
  });

  it('links no bundle before page load by default', async () => {
    const { container, getScriptContent } = createContainer();
    const { includePreloader } = await import('./preload-impl');
    const bundles = Array.from({ length: 6 }, (_, index) => `route-${index + 1}.js`);

    includePreloader(container, undefined, bundles);

    const immediateScript = getScriptContent().split(`window.addEventListener('load'`)[0];
    expect(immediateScript).toBe('');
  });

  it('emits speculative preload links when ssrPreloads is opted into', async () => {
    const { container, getScriptContent } = createContainer();
    const { includePreloader } = await import('./preload-impl');
    const bundles = Array.from({ length: 6 }, (_, index) => `route-${index + 1}.js`);

    includePreloader(container, { ssrPreloads: 2 }, bundles);

    const immediateScript = getScriptContent().split(`window.addEventListener('load'`)[0];
    expect(immediateScript).toContain('route-2.js');
    expect(immediateScript).not.toContain('route-3.js');
    expect(immediateScript).toContain("fetchPriority='low'");
  });

  it('keeps a build base holding </script> inside its scripts, and in the links it adds', async () => {
    const base = '/a"</script><b>/';
    const { container, getScriptContent } = createContainer(base);
    const { includePreloader, preloaderPre } = await import('./preload-impl');

    preloaderPre(container, {});
    includePreloader(container, { ssrPreloads: 1 }, ['x.js']);

    // Only `</script` ends a script element while the HTML is parsed.
    expect(getScriptContent()).not.toMatch(/<\/script/i);
    const linksScript = getScriptContent().split('window.addEventListener').at(-2)!;
    const hrefs: string[] = [];
    const document = {
      createElement: () => ({}),
      head: { appendChild: (link: { href: string }) => hrefs.push(link.href) },
    };
    runInNewContext(linksScript.slice(linksScript.indexOf('["x.js"]')), { document });
    expect(hrefs).toEqual([`${base}x.js`]);
  });

  it('links what the client preloader would fetch first, not the first bundles in render order', async () => {
    const { initPreloader } = await import('../core/preloader/bundle-graph');
    const { includePreloader } = await import('./preload-impl');
    // a.js only holds a component and b.js holds a handler, so the client fetches b.js first.
    initPreloader(['a.js', -4, 'b.js', -2]);
    const { container, getScriptContent } = createContainer();

    includePreloader(container, { ssrPreloads: 1 }, ['a.js', 'b.js']);

    const [linksScript, afterLoad] = getScriptContent().split(`window.addEventListener('load'`);
    expect(linksScript).toContain('["b.js"].map(');
    expect(afterLoad).toContain('p(["a.js","b.js"])');
  });

  it('keeps equally likely bundles in render order', async () => {
    const { initPreloader } = await import('../core/preloader/bundle-graph');
    const { getPreloadOrder } = await import('../core/preloader/queue');
    // a.js, b.js and c.js each import core.js and their own dep.
    initPreloader([
      'core.js',
      'a.js',
      0,
      10,
      'b.js',
      0,
      11,
      'c.js',
      0,
      12,
      'a-dep.js',
      'b-dep.js',
      'c-dep.js',
    ]);

    expect(getPreloadOrder(['a.js', 'b.js', 'c.js'])).toEqual([
      'a.js',
      'core.js',
      'a-dep.js',
      'b.js',
      'b-dep.js',
      'c.js',
      'c-dep.js',
    ]);
  });

  it("links core first for an event, since the handler's bundle imports it", async () => {
    const { getPlatform, setPlatform } = await import('@qwik.dev/core');
    const { setEvent } = await import('../core/ssr/ssr-events');
    const { createQRL } = await import('../core/shared/qrl/qrl-class');
    const { runQrl } = await import('../core/shared/qrl/handler-qrls');
    const { initPreloader } = await import('../core/preloader/bundle-graph');
    const { preloaderPost } = await import('./preload-impl');
    const runSymbol = runQrl().$symbol$;
    const platform = getPlatform();
    setPlatform({
      ...platform,
      chunkForSymbol: (symbol, chunk) => [symbol, symbol === runSymbol ? 'run.js' : chunk!],
    });
    initPreloader(['run.js', -3, 3, 'core.js', 'handler.js', -2, 3]);
    try {
      const { container, getScriptContent } = createContainer();
      Object.assign(container.serializationCtx, {
        $symbolToChunkResolver$: () => 'run.js',
        $addRoot$: () => 0,
        $eventNames$: new Set(),
      });
      setEvent(
        container.serializationCtx,
        'q-e:click',
        createQRL('handler.js', 's_handler', () => {}).m(),
        true
      );
      preloaderPost(container, { preloader: { ssrPreloads: 1 } } as any);

      const [linksScript, afterLoad] = getScriptContent().split(`window.addEventListener('load'`);
      // Render order would link run.js first.
      expect(linksScript).toContain('["core.js"].map(');
      expect(afterLoad).toContain('p(["run.js","handler.js"])');
    } finally {
      setPlatform(platform);
    }
  });

  describe('core and the eager bundles linked when the head opens', () => {
    // qwik-router.js imports core.js, which imports glue.js; a.js and b.js import each other;
    // handler.js imports core.js.
    const bundleGraph = [
      'core.js',
      4,
      'qwik-router.js',
      0,
      'glue.js',
      'a.js',
      7,
      'b.js',
      5,
      'uses-preloader.js',
      11,
      'preloader.js',
      'handler.js',
      -2,
      0,
    ];

    const createContainerLinking = (
      named: { core?: string; eagerBundles?: string[] },
      buildBase = '/build/'
    ) => {
      const created = createContainer(buildBase);
      Object.assign(created.container.resolvedManifest.manifest, { bundleGraph, ...named });
      return created;
    };
    const eagerHrefs = (elements: { attrs: Record<string, string> }[]) =>
      elements.slice(2).map((element) => element.attrs.href);

    it("links core and each eager bundle with their static imports at low priority: core 'core.js' and eagerBundles ['qwik-router.js'] give a fetchpriority=\"low\" modulepreload for glue.js, core.js and qwik-router.js", async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({
        core: 'core.js',
        eagerBundles: ['qwik-router.js'],
      });

      preloaderPre(container, {});

      expect(elements.slice(2)).toEqual(
        ['glue.js', 'core.js', 'qwik-router.js'].map((bundle) => ({
          tagName: 'link',
          attrs: { rel: 'modulepreload', href: `/build/${bundle}`, fetchpriority: 'low' },
        }))
      );
    });

    it('links the same bundles on every render of a build: a second render, with a copy of the manifest as resolveManifest makes, gives glue.js, core.js and qwik-router.js again', async () => {
      const { preloaderPre } = await import('./preload-impl');
      const first = createContainerLinking({ core: 'core.js', eagerBundles: ['qwik-router.js'] });
      const second = createContainer('/build/');
      second.container.resolvedManifest.manifest = {
        ...first.container.resolvedManifest.manifest,
      };

      preloaderPre(first.container, {});
      preloaderPre(second.container, {});

      expect(eagerHrefs(second.elements)).toEqual(
        ['glue.js', 'core.js', 'qwik-router.js'].map((bundle) => `/build/${bundle}`)
      );
    });

    it("links core alone when no plugin registered a chunk: core 'core.js' without eagerBundles gives glue.js and core.js", async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ core: 'core.js' });

      preloaderPre(container, {});

      expect(eagerHrefs(elements)).toEqual(['/build/glue.js', '/build/core.js']);
    });

    it("writes core's link before the script that starts the preloader: core.js's <link> comes before the script", async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ core: 'core.js' });
      let hrefsBeforeScript: string[] = [];
      const writeScript = container.writeScript;
      container.writeScript = (...args: unknown[]) => {
        hrefsBeforeScript = eagerHrefs(elements);
        return writeScript(...args);
      };

      preloaderPre(container, {});

      expect(hrefsBeforeScript).toContain('/build/core.js');
    });

    it('links a bundle once: qwik-router.js imports core.js, and core.js gets one <link>', async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({
        core: 'core.js',
        eagerBundles: ['qwik-router.js'],
      });

      preloaderPre(container, {});

      expect(eagerHrefs(elements).filter((href) => href === '/build/core.js')).toHaveLength(1);
    });

    it("never links the preloader's chunk again: an eager bundle that imports preloader.js gives it no second <link>", async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({
        eagerBundles: ['uses-preloader.js'],
      });

      preloaderPre(container, {});

      expect(eagerHrefs(elements)).toEqual(['/build/uses-preloader.js']);
    });

    it('gives core\'s links the page\'s nonce: nonce "abc" gives nonce="abc" on glue.js and core.js', async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ core: 'core.js' });

      preloaderPre(container, {}, 'abc');

      expect(elements.slice(2).map((element) => element.attrs.nonce)).toEqual(['abc', 'abc']);
    });

    it('follows a static import cycle once: a.js and b.js import each other, and each gets one <link>', async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ eagerBundles: ['a.js'] });

      preloaderPre(container, {});

      expect(eagerHrefs(elements)).toEqual(['/build/b.js', '/build/a.js']);
    });

    it("skips a name the bundle graph doesn't know: eagerBundles ['unknown.js'] gives no <link> for it", async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ eagerBundles: ['unknown.js'] });

      preloaderPre(container, {});

      expect(eagerHrefs(elements)).toEqual([]);
    });

    it("links nothing eagerly for a manifest that names neither: a manifest without core and eagerBundles gives the preloader's two <link>s alone", async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({});

      preloaderPre(container, {});

      expect(elements.map((element) => element.attrs.href)).toEqual([
        '/build/preloader.js',
        '/assets/bundle-graph.json',
      ]);
    });

    it('links nothing with the preloader off: preloader: false gives no <link>', async () => {
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ core: 'core.js' });

      preloaderPre(container, false);

      expect(elements).toEqual([]);
    });

    it("links nothing in dev mode: core 'core.js' gives no <link>", async () => {
      vi.stubEnv('DEV', true);
      vi.doMock('./qwik-copy', () => ({ initPreloader: vi.fn(), qTest: false }));
      vi.resetModules();
      const { preloaderPre } = await import('./preload-impl');
      const { container, elements } = createContainerLinking({ core: 'core.js' });

      preloaderPre(container, {});

      expect(elements).toEqual([]);
    });

    it('leaves core out of the links at the end, without counting it: with ssrPreloads at 1, core.js linked and handler.js referenced, the end links handler.js only', async () => {
      const { includePreloader, preloaderPre } = await import('./preload-impl');
      const { container, getScriptContent } = createContainerLinking({ core: 'core.js' });

      preloaderPre(container, {});
      const startScript = getScriptContent();
      includePreloader(container, { ssrPreloads: 1 }, ['handler.js']);

      const [linksAtTheEnd] = getScriptContent()
        .slice(startScript.length)
        .split(`window.addEventListener('load'`);
      expect(linksAtTheEnd).toContain('["handler.js"].map(');
    });

    it('leaves core and the eager bundles out of the chunks the page hands the preloader: with core.js and qwik-router.js linked, a page that references both and handler.js gives p(["handler.js"])', async () => {
      const { includePreloader, preloaderPre } = await import('./preload-impl');
      const { container, getScriptContent } = createContainerLinking({
        core: 'core.js',
        eagerBundles: ['qwik-router.js'],
      });

      preloaderPre(container, {});
      includePreloader(container, undefined, ['core.js', 'qwik-router.js', 'handler.js']);

      expect(getScriptContent()).toContain('p(["handler.js"])');
    });

    it('writes no preloader script for a page that only references core: core.js linked and alone referenced gives no script', async () => {
      const { includePreloader, preloaderPre } = await import('./preload-impl');
      const { container, getScriptContent } = createContainerLinking({ core: 'core.js' });

      preloaderPre(container, {});
      const startScript = getScriptContent();
      includePreloader(container, undefined, ['core.js']);

      expect(getScriptContent()).toBe(startScript);
    });
  });

  it("ranks each render's hint afresh, since SSR shares the preloader's state", async () => {
    const { initPreloader } = await import('../core/preloader/bundle-graph');
    const { getPreloadOrder } = await import('../core/preloader/queue');
    initPreloader(['a.js', 4, 'b.js', 4, 'shared.js']);

    expect(new Set(getPreloadOrder(['a.js']))).toEqual(new Set(['a.js', 'shared.js']));
    expect(new Set(getPreloadOrder(['b.js']))).toEqual(new Set(['b.js', 'shared.js']));
    // The same page again: its import edges must not remember the first render's priorities.
    expect(new Set(getPreloadOrder(['a.js']))).toEqual(new Set(['a.js', 'shared.js']));
  });
});
