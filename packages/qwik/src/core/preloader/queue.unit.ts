import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDocument } from '@qwik.dev/core/testing';
import { ENTRY_ELSEWHERE_MARKER } from '../shared/utils/graph-slices';

const importAndResetState = async () => {
  const { initPreloader } = await import('./bundle-graph');
  const { preload } = await import('./queue');
  return { initPreloader, preload };
};

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalHTMLElement = globalThis.HTMLElement;
const originalMessageChannel = globalThis.MessageChannel;
const originalIntersectionObserver = globalThis.IntersectionObserver;

type ViewEntry = { target: unknown; isIntersecting: boolean };

const installViewObserver = (document: Document, elementsWithHandlers: unknown[] = []) => {
  const watched = new Set<unknown>();
  let reportToPreloader: (entries: ViewEntry[]) => void = () => {};
  class TestIntersectionObserver {
    constructor(callback: (entries: ViewEntry[]) => void) {
      reportToPreloader = callback;
    }
    observe = (element: unknown) => watched.add(element);
    unobserve = (element: unknown) => watched.delete(element);
  }
  Object.assign(globalThis, { IntersectionObserver: TestIntersectionObserver });
  Object.assign(document, {
    evaluate: () => ({
      snapshotLength: elementsWithHandlers.length,
      snapshotItem: (index: number) => elementsWithHandlers[index],
    }),
  });
  return { watched, report: (entries: ViewEntry[]) => reportToPreloader(entries) };
};

const elementWith = (attributes: Record<string, string>) => ({
  attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
});

const installBrowserGlobals = () => {
  const document = createDocument();
  const HTMLElement = function HTMLElement() {};
  HTMLElement.toString = () => 'function HTMLElement() { [native code] }';

  Object.assign(globalThis, {
    window: { document },
    document,
    HTMLElement,
  });
  installViewObserver(document);

  return document;
};

const installTestMessageChannels = () => {
  const channels: TestMessageChannel[] = [];
  class TestMessageChannel {
    port1 = { onmessage: null as null | (() => void), close: vi.fn() };
    port2 = { postMessage: vi.fn(), close: vi.fn() };
    constructor() {
      channels.push(this);
    }
  }
  Object.assign(globalThis, { MessageChannel: TestMessageChannel });
  return channels;
};

const installTestPlatform = async () => {
  const { setPlatform } = await import('../shared/platform/platform');
  const { getTestPlatform } = await import('../../testing/platform');
  setPlatform(getTestPlatform() as any);
};

const flushPromises = () =>
  Promise.resolve()
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve());

const createLinearGraph = (length: number) => {
  const serialized: (string | number)[] = [];
  for (let i = 0; i < length; i++) {
    const nameIndex = serialized.length;
    serialized.push(i === 0 ? 'entry-a.js' : `dep-${i}.js`);
    if (i < length - 1) {
      serialized.push(-10);
      serialized.push(nameIndex + 3);
    }
  }
  return serialized;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();

  Object.assign(globalThis, {
    window: originalWindow,
    document: originalDocument,
    HTMLElement: originalHTMLElement,
    MessageChannel: originalMessageChannel,
    IntersectionObserver: originalIntersectionObserver,
  });
});

const startPreloaderWith = async (graph: (string | number)[]) => {
  const document = installBrowserGlobals();
  Object.assign(globalThis, { MessageChannel: undefined });
  vi.spyOn(performance, 'now').mockImplementation(() => 0);
  vi.resetModules();
  await installTestPlatform();
  const { initPreloader, preload } = await importAndResetState();
  initPreloader(graph);
  return { document, preload };
};

const failPreload = (document: Document) =>
  (document.head.querySelector('link') as HTMLLinkElement).onerror!(new Event('error'));

const preloadLinks = (document: Document) =>
  Array.from(document.head.querySelectorAll('link'), (link) => ({
    name: link.href.split('/').pop(),
    priority: link.getAttribute('fetchpriority'),
  }));

const linkNames = (document: Document) =>
  Array.from(document.head.querySelectorAll('link'), (link) =>
    new URL(link.href).pathname.split('/').pop()
  );

const loadLinks = (document: Document) => {
  const links = document.head.querySelectorAll('link');
  for (let i = 0; i < links.length; i++) {
    links[i].onload!({} as Event);
  }
};

const LAYOUT_AND_ROUTE_GRAPH = ['DocsLayout', -7, 3, 'layout.js', 'docs/intro/', -7, 7, 'page.js'];

const loadGraphOfThreeHandlers = async (maxIdlePreloads = 1) => {
  const { loadBundleGraph } = await import('./bundle-graph');
  const { preload } = await import('./queue');
  const graph = { text: async () => JSON.stringify(['first.js', 'second.js', 'third.js']) };
  loadBundleGraph('/build/', Promise.resolve(graph as Response), { P: maxIdlePreloads });
  preload(['first.js', 'second.js', 'third.js']);
};

const listenerFor = (document: Document, eventName: string) => {
  const listen = vi.spyOn(document, 'addEventListener');
  return () =>
    listen.mock.calls.find(([name]) => name === eventName)![1] as (event: unknown) => void;
};

const intentOn = (...path: unknown[]) => ({ composedPath: () => path });

type ChunkKind = 'handler' | 'other-qrl' | 'component';

const KIND_MARKERS: Record<ChunkKind, number> = { handler: -2, 'other-qrl': -3, component: -4 };

const graphOf = (
  entries: Record<string, { kind?: ChunkKind; imports?: string[]; qrls?: string[] }>
) => {
  const positions = new Map<string, number>();
  let position = 0;
  for (const [name, { kind, imports = [], qrls = [] }] of Object.entries(entries)) {
    positions.set(name, position);
    position += 1 + (kind ? 1 : 0) + imports.length + (qrls.length ? 1 + qrls.length : 0);
  }
  const serialized: (string | number)[] = [];
  for (const [name, { kind, imports = [], qrls = [] }] of Object.entries(entries)) {
    serialized.push(name);
    if (kind) {
      serialized.push(KIND_MARKERS[kind]);
    }
    serialized.push(...imports.map((dep) => positions.get(dep)!));
    if (qrls.length) {
      serialized.push(-1, ...qrls.map((dep) => positions.get(dep)!));
    }
  }
  return serialized;
};

const CARD_PAGE = graphOf({
  'page/': { qrls: ['card-render.js', 'card-tasks.js', 'card-events.js'] },
  'card-render.js': { kind: 'component' },
  'card-tasks.js': { kind: 'other-qrl' },
  'card-events.js': { kind: 'handler', imports: ['card.js'] },
  'card.js': {},
});

const preloadWithGraph = async (serializedGraph: (string | number)[]) => {
  const document = installBrowserGlobals();
  Object.assign(globalThis, { MessageChannel: undefined });
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.resetModules();
  await installTestPlatform();
  const { initPreloader, preload } = await importAndResetState();
  initPreloader(serializedGraph);
  return { document, preload };
};

const preloadBeforeGraph = async () => {
  const document = installBrowserGlobals();
  Object.assign(globalThis, { MessageChannel: undefined });
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.resetModules();
  await installTestPlatform();
  const { loadBundleGraph } = await import('./bundle-graph');
  const { preload } = await import('./queue');
  let deliver!: (response: Response) => void;
  loadBundleGraph('/build/', new Promise<Response>((resolve) => (deliver = resolve)));
  const deliverGraph = async (serializedGraph: (string | number)[]) => {
    deliver({ text: async () => JSON.stringify(serializedGraph) } as Response);
    await vi.runAllTimersAsync();
  };
  return { document, preload, deliverGraph };
};

describe('speculative preloads', () => {
  test('appends preloads directly to head within a trigger slice', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const headAppend = vi.spyOn(document.head, 'appendChild');
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['entry-a.js', 'entry-b.js']);
    preload(['entry-a.js', 'entry-b.js'], 1);

    expect(headAppend).toHaveBeenCalledTimes(0);
    expect(document.head.querySelectorAll('link').length).toBe(0);

    vi.runAllTimers();

    expect(headAppend).toHaveBeenCalledTimes(2);
    expect(headAppend.mock.calls[0][0].nodeName).toBe('LINK');
    expect(document.head.querySelectorAll('link').length).toBe(2);
  });

  test('limits concurrent speculative preloads to maxIdlePreloads', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader } = await import('./bundle-graph');
    const { preload } = await import('./queue');

    const bundles = Array.from({ length: 30 }, (_, index) => `entry-${index}.js`);
    initPreloader(bundles);
    preload(bundles, 0.8);
    vi.runAllTimers();

    // Links never load in the test document, so the limit stays saturated.
    expect(document.head.querySelectorAll('link').length).toBe(25);
  });

  test('preloads equally likely hinted bundles in hint order', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['a.js', 'b.js', 'c.js']);
    preload(['a.js', 'b.js', 'c.js'], 0.8);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['a.js', 'b.js', 'c.js']);
  });

  test('holds speculative preloads while a highest priority bundle is loading', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader, preload } = await importAndResetState();

    const speculative = Array.from({ length: 5 }, (_, index) => `spec-${index}.js`);
    initPreloader(['highest-priority.js', ...speculative]);
    preload(speculative, 0.8);
    preload('highest-priority.js', 1);
    vi.runAllTimers();

    const links = () => Array.from(document.head.querySelectorAll('link')) as HTMLLinkElement[];
    expect(links().map((link) => link.href.split('/').pop())).toEqual(['highest-priority.js']);

    links()[0].onload!(new Event('load'));
    vi.runAllTimers();

    expect(
      links()
        .map((link) => link.href.split('/').pop())
        .sort()
    ).toEqual(speculative);
  });

  test('holds speculative preloads once an in-flight preload becomes highest priority', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader, preload } = await importAndResetState();

    const bundles = Array.from({ length: 30 }, (_, index) => `spec-${index}.js`);
    initPreloader(bundles);
    preload(bundles, 0.8);
    vi.runAllTimers();
    const links = () => Array.from(document.head.querySelectorAll('link')) as HTMLLinkElement[];
    expect(links().length).toBe(25);

    preload(links()[0].href.split('/').pop()!, 1);
    vi.runAllTimers();
    links()[1].onload!(new Event('load'));
    vi.runAllTimers();

    expect(links().length).toBe(24);
  });

  test('asks the browser for low priority on speculative preloads only', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['highest-priority.js', 'spec.js']);
    preload('highest-priority.js', 1);
    vi.runAllTimers();
    const highestPriority = document.head.querySelector('link') as HTMLLinkElement;
    highestPriority.onload!(new Event('load'));
    preload('spec.js', 0.8);
    vi.runAllTimers();
    const spec = document.head.querySelector('link') as HTMLLinkElement;

    expect(highestPriority.getAttribute('fetchpriority')).toBe(null);
    expect(spec.href.split('/').pop()).toBe('spec.js');
    expect(spec.getAttribute('fetchpriority')).toBe('low');
  });

  test('a limit of 0 starts no speculative preload, and still preloads at the highest priority', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');

    const graph = { text: async () => JSON.stringify(['speculative.js', 'highest-priority.js']) };
    loadBundleGraph('/build/', Promise.resolve(graph as Response), { P: 0 });
    await vi.runAllTimersAsync();
    preload('speculative.js', 0.8);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual([]);

    preload('highest-priority.js', 1);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual(['highest-priority.js']);
  });
});

describe('highest priority preloads', () => {
  test('keeps a bundle at the highest priority when a later hint gives it a lower priority', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['highest-priority.js']);
    preload('highest-priority.js', 1);
    preload('highest-priority.js', 0.6);
    vi.runAllTimers();

    const highestPriority = document.head.querySelector('link') as HTMLLinkElement;
    expect(highestPriority.getAttribute('fetchpriority')).toBe(null);
  });

  test('keeps a highest priority dependency at the highest priority when another importer is hinted at a lower priority', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['highest-priority.js', -9, 6, 'other.js', -9, 6, 'shared.js']);
    preload('highest-priority.js', 1);
    preload('other.js', 0.6);
    vi.runAllTimers();

    const links = Array.from(document.head.querySelectorAll('link')) as HTMLLinkElement[];
    const shared = links.find((link) => link.href.endsWith('shared.js'))!;
    expect(shared.getAttribute('fetchpriority')).toBe(null);
  });

  test.each([true, false])(
    'propagates the highest priority to static descendants (buffered hints=%s)',
    async (buffered) => {
      const document = installBrowserGlobals();
      Object.assign(globalThis, { MessageChannel: undefined });
      vi.spyOn(performance, 'now').mockReturnValue(0);
      vi.resetModules();
      await installTestPlatform();
      const { loadBundleGraph } = await import('./bundle-graph');
      const { preload, bundles } = await import('./queue');
      const loadGraph = () =>
        loadBundleGraph(
          '/build/',
          Promise.resolve({
            text: async () =>
              JSON.stringify(['a.js', -1, 3, 'b.js', -1, 6, 'c.js', 8, 'static-child.js']),
          } as Response)
        );

      if (!buffered) {
        loadGraph();
        await vi.runAllTimersAsync();
      }
      preload('c.js', 0.988);
      preload('b.js', 0.995);
      preload('a.js', 1);
      if (buffered) {
        vi.runAllTimers();
        loadGraph();
      }
      await vi.runAllTimersAsync();

      expect(bundles.get('c.js')!.$priority$).toBe(0.99);
      expect(bundles.get('static-child.js')!.$priority$).toBe(1);
      const childLink = document.head.querySelector('link[href$="/static-child.js"]');
      expect(childLink).not.toBeNull();
      expect(childLink!.getAttribute('fetchpriority')).not.toBe('low');
    }
  );

  test('a hint on a bundle whose dependencies lead back to it preloads each bundle once', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['page-a.js', -7, 3, 'page-b.js', -7, 0]);
    preload('page-a.js', 1);
    vi.runAllTimers();

    expect(linkNames(document).sort()).toEqual(['page-a.js', 'page-b.js']);
  });

  test('a highest priority hint of several names preloads the bundles of each, never the names', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(LAYOUT_AND_ROUTE_GRAPH);
    preload(['DocsLayout', 'docs/intro/'], 1);
    vi.runAllTimers();

    expect(linkNames(document).sort()).toEqual(['layout.js', 'page.js']);
  });
});

describe('failed preloads', () => {
  test('preloads a bundle again once it is hinted at the highest priority, after its preload failed', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['entry-a.js']);
    preload('entry-a.js', 0.8);
    vi.runAllTimers();
    const failed = document.head.querySelector('link') as HTMLLinkElement;
    failed.onerror!(new Event('error'));
    preload('entry-a.js', 1);
    vi.runAllTimers();

    const retried = document.head.querySelector('link') as HTMLLinkElement;
    expect(retried.href.split('/').pop()).toBe('entry-a.js');
    expect(retried.getAttribute('fetchpriority')).toBe(null);
  });

  test('retries a failed speculative preload once, after a delay', async () => {
    const { document, preload } = await startPreloaderWith(['entry-a.js']);
    preload('entry-a.js', 0.8);
    vi.runAllTimers();

    failPreload(document);
    vi.advanceTimersByTime(100);
    expect(preloadLinks(document)).toEqual([]);

    vi.runAllTimers();
    expect(preloadLinks(document)).toEqual([{ name: 'entry-a.js', priority: 'low' }]);
  });

  test('retries a failed highest priority preload at once', async () => {
    const { document, preload } = await startPreloaderWith(['entry-a.js']);
    preload('entry-a.js', 1);
    vi.runAllTimers();

    failPreload(document);
    vi.advanceTimersByTime(10);

    expect(preloadLinks(document)).toEqual([{ name: 'entry-a.js', priority: null }]);
  });

  test('stops after the retry fails too, even when the same hint comes again', async () => {
    const { document, preload } = await startPreloaderWith(['entry-a.js']);
    preload('entry-a.js', 0.8);
    vi.runAllTimers();
    failPreload(document);
    vi.runAllTimers();

    failPreload(document);
    vi.runAllTimers();
    expect(preloadLinks(document)).toEqual([]);

    preload('entry-a.js', 0.8);
    vi.runAllTimers();
    expect(preloadLinks(document)).toEqual([]);
  });

  test('does not retry a preload that failed while the browser is offline', async () => {
    const { document, preload } = await startPreloaderWith(['entry-a.js']);
    vi.stubGlobal('navigator', { onLine: false });
    preload('entry-a.js', 0.8);
    vi.runAllTimers();

    failPreload(document);
    vi.runAllTimers();

    expect(preloadLinks(document)).toEqual([]);
  });

  test('gives every failed preload two new attempts when the network comes back', async () => {
    const { document, preload } = await startPreloaderWith(['entry-a.js']);
    const listen = vi.fn();
    document.defaultView!.addEventListener = listen;
    vi.stubGlobal('navigator', { onLine: false });
    preload('entry-a.js', 0.8);
    vi.runAllTimers();
    failPreload(document);
    vi.runAllTimers();

    vi.stubGlobal('navigator', { onLine: true });
    const onNetworkBack = listen.mock.calls.find(([type]) => type === 'online')![1];
    onNetworkBack();
    vi.runAllTimers();
    expect(preloadLinks(document)).toEqual([{ name: 'entry-a.js', priority: 'low' }]);

    failPreload(document);
    vi.runAllTimers();
    expect(preloadLinks(document)).toEqual([{ name: 'entry-a.js', priority: 'low' }]);

    failPreload(document);
    vi.runAllTimers();
    expect(preloadLinks(document)).toEqual([]);
  });

  test('a hint at the highest priority still preloads a bundle whose two attempts failed', async () => {
    const { document, preload } = await startPreloaderWith(['entry-a.js']);
    preload('entry-a.js', 0.8);
    vi.runAllTimers();
    failPreload(document);
    vi.runAllTimers();
    failPreload(document);
    vi.runAllTimers();

    preload('entry-a.js', 1);
    vi.runAllTimers();

    expect(preloadLinks(document)).toEqual([{ name: 'entry-a.js', priority: null }]);
  });
});

describe('yielding to the main thread', () => {
  test('yields after the frame budget and resumes later', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      now += 10;
      return now;
    });
    vi.resetModules();
    await installTestPlatform();

    const headAppend = vi.spyOn(document.head, 'appendChild');
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['entry-a.js', 'entry-b.js', 'entry-c.js']);
    preload(['entry-a.js', 'entry-b.js', 'entry-c.js'], 1);

    expect(document.head.querySelectorAll('link').length).toBe(0);
    expect(headAppend).toHaveBeenCalledTimes(0);

    vi.advanceTimersToNextTimer();

    expect(document.head.querySelectorAll('link').length).toBe(0);
    expect(headAppend).toHaveBeenCalledTimes(0);

    vi.advanceTimersToNextTimer();

    expect(document.head.querySelectorAll('link').length).toBe(1);
    expect(headAppend).toHaveBeenCalledTimes(1);
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function));

    vi.advanceTimersToNextTimer();

    expect(document.head.querySelectorAll('link').length).toBe(2);
    expect(headAppend).toHaveBeenCalledTimes(2);

    vi.advanceTimersToNextTimer();

    expect(document.head.querySelectorAll('link').length).toBe(3);
    expect(headAppend).toHaveBeenCalledTimes(3);
  });

  test('yields during dependency propagation and resumes later', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    const nowValues = [0, 5, 20, 20, 21, 22, 30, 35, 40, 41, 42];
    let lastNow = nowValues[nowValues.length - 1];
    vi.spyOn(performance, 'now').mockImplementation(() => {
      const next = nowValues.shift();
      if (typeof next === 'number') {
        lastNow = next;
        return next;
      }
      lastNow++;
      return lastNow;
    });
    vi.resetModules();
    await installTestPlatform();

    const headAppend = vi.spyOn(document.head, 'appendChild');
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(createLinearGraph(4));
    preload('entry-a.js', 1);

    expect(timeoutSpy).toHaveBeenCalledTimes(1);
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function));
    expect(document.head.querySelectorAll('link').length).toBe(0);
    expect(headAppend).toHaveBeenCalledTimes(0);

    vi.advanceTimersToNextTimer();

    expect(document.head.querySelectorAll('link').length).toBe(0);
    expect(headAppend).toHaveBeenCalledTimes(0);

    vi.runAllTimers();

    expect(document.head.querySelectorAll('link').length).toBe(4);
    expect(headAppend.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  test('can yield more than once while propagating dependencies', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      const stack = new Error().stack ?? '';
      if (stack.includes('processPendingAdjustments')) {
        now += 20;
        return now;
      }
      return 0;
    });
    vi.resetModules();
    await installTestPlatform();

    const headAppend = vi.spyOn(document.head, 'appendChild');
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(createLinearGraph(7));
    preload('entry-a.js', 1);

    expect(timeoutSpy).toHaveBeenCalledTimes(1);
    expect(document.head.querySelectorAll('link').length).toBe(0);

    vi.advanceTimersToNextTimer();

    expect(timeoutSpy.mock.calls.length).toBeGreaterThan(2);
    expect(document.head.querySelectorAll('link').length).toBeLessThan(7);

    vi.runAllTimers();

    expect(document.head.querySelectorAll('link').length).toBe(7);
    expect(headAppend.mock.calls.length).toBeGreaterThan(1);
  });

  test('defers bundle graph re-adjustment to a later task', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    const headAppend = vi.spyOn(document.head, 'appendChild');
    const timeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');

    preload('entry-a.js', 1);
    loadBundleGraph(
      '',
      Promise.resolve({
        text: () => Promise.resolve(JSON.stringify(createLinearGraph(4))),
      } as Response)
    );

    await flushPromises();

    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function));
    expect(headAppend).not.toHaveBeenCalled();

    vi.runOnlyPendingTimers();

    expect(headAppend).toHaveBeenCalled();
  });
});

describe('waiting for the bundle graph', () => {
  test('holds speculative preloads until the bundle graph has loaded, but not highest priority ones', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    let deliverGraph!: (response: Response) => void;
    loadBundleGraph('/build/', new Promise<Response>((resolve) => (deliverGraph = resolve)));

    preload('speculative.js', 0.8);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual([]);

    preload('highest-priority.js', 1);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual(['highest-priority.js']);

    deliverGraph({
      text: async () => JSON.stringify(['speculative.js', 'highest-priority.js']),
    } as Response);
    document.head.querySelector('link')!.onload!({} as Event);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual(['speculative.js']);
  });

  test('starts speculative preloads when the bundle graph fails to load', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    loadBundleGraph('/build/', Promise.reject(new Error('offline')));

    preload('speculative.js', 0.8);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['speculative.js']);
  });

  test('still preloads a bundle first hinted after the bundle graph failed to load', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    loadBundleGraph('/build/', Promise.reject(new Error('offline')));
    await vi.runAllTimersAsync();

    preload('hinted-late.js', 1);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['hinted-late.js']);
  });

  test('starts speculative preloads when no bundle graph is requested', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    loadBundleGraph('/build/');

    preload('speculative.js', 0.8);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['speculative.js']);
  });
});

describe('hints made before the preloader or the bundle graph loaded', () => {
  test('applies hints buffered before the preloader chunk loaded', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, {
      MessageChannel: undefined,
    });
    vi.spyOn(performance, 'now').mockImplementation(() => 0);
    vi.resetModules();
    await installTestPlatform();

    // Buffered by core's copy of the bridge, e.g. the clicked handler's chunk
    const g = globalThis as { qPreload?: unknown; qPreloadQueue?: unknown[] };
    delete g.qPreload;
    g.qPreloadQueue = [['entry-a.js', 1]];
    // The chunk entry: evaluates bundle-graph and queue in the bundled order
    await import('./index');
    const { initPreloader } = await import('./bundle-graph');
    initPreloader(['entry-a.js']);
    await flushPromises();
    vi.runAllTimers();

    const names = Array.from(document.head.querySelectorAll('link')).map((link) =>
      (link as HTMLLinkElement).href.split('/').pop()
    );
    expect(names).toEqual(['entry-a.js']);
    delete g.qPreloadQueue;
  });

  test('replays buffered hints without allocating unrelated BundleImport records', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload, bundles } = await import('./queue');
    preload('route/', 1);
    loadBundleGraph(
      '/build/',
      Promise.resolve({
        text: async () =>
          JSON.stringify(['route/', 2, 'route.js', 4, 'helper.js', 'unrelated.js', 'other/']),
      } as Response)
    );
    await vi.runAllTimersAsync();
    expect([...bundles.keys()]).toEqual(['route/', 'route.js', 'helper.js']);
    expect(
      Array.from(document.head.querySelectorAll('link'), (link) => new URL(link.href).pathname)
    ).toEqual(['/build/route.js', '/build/helper.js']);
  });

  test('yields while replaying many hints buffered before the graph arrives', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload, bundles } = await import('./queue');
    const hints = Array.from({ length: 100 }, (_, index) => `route-${index}/`);
    const serialized: (string | number)[] = [];
    for (let i = 0; i < hints.length; i++) {
      serialized.push(hints[i], serialized.length + 2, `entry-${i}.js`);
    }
    serialized.push('unused.js');

    preload(hints, 1);
    vi.runAllTimers();
    expect(bundles.size).toBe(hints.length);
    expect(document.head.querySelectorAll('link')).toHaveLength(0);

    clock.mockImplementation(() => (now += 6));
    loadBundleGraph(
      '/build/',
      Promise.resolve({ text: async () => JSON.stringify(serialized) } as Response)
    );
    await flushPromises();

    const replayed = hints.filter((name) => bundles.get(name)!.$deps$);
    expect(replayed.length).toBeGreaterThan(0);
    expect(replayed.length).toBeLessThan(hints.length);
    expect(document.head.querySelectorAll('link')).toHaveLength(0);

    await vi.runAllTimersAsync();

    expect(
      Array.from(
        document.head.querySelectorAll('link'),
        (link) => new URL(link.href).pathname
      ).sort()
    ).toEqual(hints.map((_, index) => `/build/entry-${index}.js`).sort());
    expect(bundles.size).toBe(hints.length * 2);
    expect(bundles.has('unused.js')).toBe(false);
  });

  test('schedules a single adjustment task for many replayed hints', async () => {
    installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    const hints = Array.from({ length: 50 }, (_, index) => `hint-${index}.js`);
    preload(hints, 0.8);
    vi.runAllTimers();

    loadBundleGraph(
      '/build/',
      Promise.resolve({ text: async () => JSON.stringify(hints) } as Response)
    );
    for (let tick = 0; tick < 10; tick++) {
      await Promise.resolve();
    }

    const adjustmentTaskAndTriggerTask = 2;
    expect(vi.getTimerCount()).toBe(adjustmentTaskAndTriggerTask);
  });

  test('keeps newer highest priority hints when buffered replay resumes after yielding', async () => {
    installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload, bundles } = await import('./queue');
    const chain = createLinearGraph(50);
    const serialized = [
      'first/',
      6,
      'second/',
      6,
      'third/',
      6 + chain.length,
      ...chain.map((entry) => (typeof entry === 'number' && entry >= 0 ? entry + 6 : entry)),
      'last.js',
    ];

    preload(['first/', 'second/'], 1);
    preload('third/', 0.8);
    vi.runAllTimers();
    clock.mockImplementation(() => (now += 6));
    loadBundleGraph(
      '/build/',
      Promise.resolve({ text: async () => JSON.stringify(serialized) } as Response)
    );
    await flushPromises();
    expect(bundles.get('third/')!.$deps$).toBeUndefined();

    preload('third/', 1);
    await vi.runAllTimersAsync();

    expect(bundles.get('third/')!.$priority$).toBe(1);
    expect(bundles.get('last.js')!.$priority$).toBe(1);
  });

  test('keeps highest priority links at the highest priority between buffered replay slices', async () => {
    const document = installBrowserGlobals();
    const channels = installTestMessageChannels();
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload, bundles } = await import('./queue');
    const [trigger, adjust] = channels;

    preload('route/', 1);
    preload('highest-priority.js', 0.8);
    adjust.port1.onmessage!();
    clock.mockImplementation(() => (now += 11));
    loadBundleGraph(
      '/build/',
      Promise.resolve({
        text: async () => JSON.stringify(['route/', 2, 'highest-priority.js', 4, 'leaf.js']),
      } as Response)
    );
    await flushPromises();
    const replay = channels[2];
    clock.mockImplementation(() => now);
    adjust.port1.onmessage!();
    expect(bundles.get('highest-priority.js')!.$priority$).toBe(1);

    replay.port1.onmessage!();
    expect(bundles.get('highest-priority.js')!.$priority$).toBe(1);
    trigger.port1.onmessage!();
    const highestPriorityLink = document.head.querySelector('link[href$="highest-priority.js"]');
    expect(highestPriorityLink).not.toBeNull();
    expect(highestPriorityLink!.getAttribute('fetchpriority')).not.toBe('low');

    adjust.port1.onmessage!();
    trigger.port1.onmessage!();
    const leafLink = document.head.querySelector('link[href$="leaf.js"]');
    expect(leafLink).not.toBeNull();
    expect(leafLink!.getAttribute('fetchpriority')).not.toBe('low');
    expect(bundles.get('highest-priority.js')!.$priority$).toBe(1);
  });

  test('keeps a dependency at the highest priority when its importer is replayed in a later slice', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    let deliverGraph!: (response: Response) => void;
    loadBundleGraph('/build/', new Promise<Response>((resolve) => (deliverGraph = resolve)));
    preload('dependency.js', 0.8);
    preload(['filler-1.js', 'filler-2.js', 'filler-3.js'], 0.5);
    preload('importer.js', 1);
    await vi.runAllTimersAsync();
    document.head.querySelector('link')!.onload!({} as Event);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual([]);

    clock.mockImplementation(() => (now += 6));
    deliverGraph({
      text: async () =>
        JSON.stringify([
          'dependency.js',
          'filler-1.js',
          'filler-2.js',
          'filler-3.js',
          'importer.js',
          0,
        ]),
    } as Response);
    await vi.runAllTimersAsync();

    const dependencyLink = document.head.querySelector('link[href$="/dependency.js"]')!;
    expect(dependencyLink.getAttribute('fetchpriority')).toBeNull();
  });

  test('closes the replay MessageChannel after its final slice', async () => {
    installBrowserGlobals();
    const channels = installTestMessageChannels();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 11));
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');

    preload(['first/', 'second/'], 1);
    loadBundleGraph(
      '/build/',
      Promise.resolve({ text: async () => JSON.stringify(['first/', 'second/']) } as Response)
    );
    await flushPromises();

    const replay = channels[2];
    expect(replay.port2.postMessage).toHaveBeenCalledTimes(1);
    expect(replay.port1.close).not.toHaveBeenCalled();
    expect(replay.port2.close).not.toHaveBeenCalled();

    replay.port1.onmessage!();

    expect(replay.port1.onmessage).toBeNull();
    expect(replay.port1.close).toHaveBeenCalledTimes(1);
    expect(replay.port2.close).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 2; i++) {
      expect(channels[i].port1.close).not.toHaveBeenCalled();
      expect(channels[i].port2.close).not.toHaveBeenCalled();
    }
  });

  test('sends a bundle hinted at the highest priority before the preloader started ahead of speculative ones once the graph arrives', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { nextTriggerMacroTask, preload } = await import('./queue');

    preload('highest-priority.js', 1);
    await vi.runAllTimersAsync();
    let deliverGraph!: (response: Response) => void;
    loadBundleGraph('/build/', new Promise<Response>((resolve) => (deliverGraph = resolve)));
    preload('speculative.js', 0.6);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual([]);

    nextTriggerMacroTask();
    deliverGraph({
      text: async () => JSON.stringify(['highest-priority.js', 'speculative.js']),
    } as Response);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['highest-priority.js']);
  });

  test('a layout key hinted before the bundle graph loaded is preloaded once it loads', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { nextTriggerMacroTask, preload } = await import('./queue');

    preload(['DocsLayout', 'docs/intro/'], 1);
    await vi.runAllTimersAsync();
    let deliverGraph!: (response: Response) => void;
    loadBundleGraph('/build/', new Promise<Response>((resolve) => (deliverGraph = resolve)));
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual([]);

    nextTriggerMacroTask();
    deliverGraph({ text: async () => JSON.stringify(LAYOUT_AND_ROUTE_GRAPH) } as Response);
    await vi.runAllTimersAsync();

    expect(linkNames(document).sort()).toEqual(['layout.js', 'page.js']);
  });

  test('a chunk hinted before the bundle graph loaded still goes with the handler that imports it', async () => {
    const { document, preload, deliverGraph } = await preloadBeforeGraph();

    preload(['card-events.js', 'card-tasks.js', 'card-render.js'], 0.6);
    await vi.runAllTimersAsync();
    await deliverGraph(
      graphOf({
        'card-events.js': { kind: 'handler', imports: ['card-render.js'] },
        'card-tasks.js': { kind: 'other-qrl' },
        'card-render.js': { kind: 'component' },
      })
    );

    expect(linkNames(document)).toEqual(['card-events.js', 'card-render.js', 'card-tasks.js']);
  });

  test('before the bundle graph loaded, a stronger hint replaces an earlier hint for a page to render', async () => {
    const { document, preload, deliverGraph } = await preloadBeforeGraph();

    preload('card-render.js', 0.5, true);
    preload(['card-render.js', 'card-tasks.js'], 0.8);
    await vi.runAllTimersAsync();
    await deliverGraph(
      graphOf({
        'card-render.js': { kind: 'component' },
        'card-tasks.js': { kind: 'other-qrl' },
      })
    );

    expect(linkNames(document)).toEqual(['card-tasks.js', 'card-render.js']);
  });

  test('a weaker hint made before the bundle graph loaded does not reorder what a stronger one reaches', async () => {
    const { document, preload, deliverGraph } = await preloadBeforeGraph();

    preload('card-events.js', 0.8);
    preload('card-render.js', 0.5, true);
    await vi.runAllTimersAsync();
    await deliverGraph(
      graphOf({
        'card-events.js': { kind: 'handler', qrls: ['card-render.js', 'card-tasks.js'] },
        'card-render.js': { kind: 'component' },
        'card-tasks.js': { kind: 'other-qrl' },
      })
    );

    expect(linkNames(document)).toEqual(['card-events.js', 'card-tasks.js', 'card-render.js']);
  });
});

describe('order by priority and kind', () => {
  test('among the chunks one hint reaches, handlers go first, then other QRLs, then components', async () => {
    const { document, preload } = await preloadWithGraph(CARD_PAGE);

    preload('page/', 0.6);
    vi.runAllTimers();

    expect(linkNames(document).filter((name) => name !== 'card.js')).toEqual([
      'card-events.js',
      'card-tasks.js',
      'card-render.js',
    ]);
  });

  test("a chunk's static imports are preloaded with it", async () => {
    const { document, preload } = await preloadWithGraph(CARD_PAGE);

    preload('page/', 0.6);
    vi.runAllTimers();

    expect(linkNames(document).slice(0, 2)).toEqual(['card-events.js', 'card.js']);
  });

  test('a stronger hint goes first, whatever the kinds', async () => {
    const { document, preload } = await preloadWithGraph(CARD_PAGE);

    preload('card-events.js', 0.6);
    preload('card-render.js', 0.8);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['card-render.js', 'card-events.js', 'card.js']);
  });

  test('a hint preloads every chunk it reaches, however many imports away', async () => {
    const chain = Object.fromEntries(
      Array.from({ length: 12 }, (_, index) => [
        `chunk-${index}.js`,
        index < 11 ? { qrls: [`chunk-${index + 1}.js`] } : {},
      ])
    );
    const { document, preload } = await preloadWithGraph(graphOf(chain));

    preload('chunk-0.js', 0.6);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(Object.keys(chain));
  });

  test('a hint for a page to render preloads components first', async () => {
    const { document, preload } = await preloadWithGraph(CARD_PAGE);

    preload('page/', 0.6, true);
    vi.runAllTimers();

    expect(linkNames(document).filter((name) => name !== 'card.js')).toEqual([
      'card-render.js',
      'card-tasks.js',
      'card-events.js',
    ]);
  });

  test('a dependency takes the strongest hint that reached it', async () => {
    installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload, bundles } = await import('./queue');
    preload('a.js', 0.6);
    preload('b.js', 0.8);
    vi.runAllTimers();
    loadBundleGraph(
      '/build/',
      Promise.resolve({
        text: async () => JSON.stringify(['a.js', -1, 6, 'b.js', -1, 6, 'c.js']),
      } as Response)
    );
    await vi.runAllTimersAsync();
    expect(bundles.get('c.js')!.$priority$).toBe(0.8);

    preload('a.js', 0.9);
    await vi.runAllTimersAsync();

    expect(bundles.get('c.js')!.$priority$).toBe(0.9);
  });
});

describe('handlers in view', () => {
  test('preloads the handlers of an element in view before the other speculative preloads', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const button = elementWith({ 'q-e:click': 'third.js#s_click' });
    const view = installViewObserver(document, [button]);

    await loadGraphOfThreeHandlers();
    view.report([{ target: button, isIntersecting: true }]);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['third.js']);
  });

  test('leaves the handlers of an element out of view at their place, and keeps watching it', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const button = elementWith({ 'q-e:click': 'third.js#s_click' });
    const view = installViewObserver(document, [button]);

    await loadGraphOfThreeHandlers();
    view.report([{ target: button, isIntersecting: false }]);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['first.js']);
    expect(view.watched.has(button)).toBe(true);
  });

  test('stops watching an element once it came into view', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const button = elementWith({ 'q-e:click': 'third.js#s_click' });
    const view = installViewObserver(document, [button]);

    await loadGraphOfThreeHandlers();
    expect(view.watched.has(button)).toBe(true);
    view.report([{ target: button, isIntersecting: true }]);

    expect(view.watched.has(button)).toBe(false);
  });

  test('keeps the order of the elements that come into view together', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const upper = elementWith({ 'q-e:click': 'second.js#s_click' });
    const lower = elementWith({ 'q-e:click': 'third.js#s_click' });
    const view = installViewObserver(document, [upper, lower]);

    await loadGraphOfThreeHandlers(2);
    view.report([
      { target: upper, isIntersecting: true },
      { target: lower, isIntersecting: true },
    ]);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['second.js', 'third.js']);
  });

  test("an element in view raises every chunk of its handlers, but not its document handlers'", async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { bundles } = await import('./queue');
    const input = elementWith({
      'q-e:input': 'second.js#s_input##third.js|#0',
      'q-d:scroll': 'first.js#s_scroll',
    });
    const view = installViewObserver(document, [input]);

    await loadGraphOfThreeHandlers();
    view.report([{ target: input, isIntersecting: true }]);
    await vi.runAllTimersAsync();

    const priorityOf = (name: string) => bundles.get(name)!.$priority$;
    expect(priorityOf('second.js')).toBeGreaterThan(priorityOf('first.js'));
    expect(priorityOf('third.js')).toBe(priorityOf('second.js'));
  });

  test('a q-editor attribute that names third.js leaves third.js at its place', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const editor = elementWith({ 'q-editor': 'third.js#s_edit' });
    const view = installViewObserver(document, [editor]);

    await loadGraphOfThreeHandlers();
    view.report([{ target: editor, isIntersecting: true }]);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['first.js']);
  });

  test('a q-ep:scroll handler in view is preloaded before the other speculative preloads', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const list = elementWith({ 'q-ep:scroll': 'third.js#s_scroll' });
    const view = installViewObserver(document, [list]);

    await loadGraphOfThreeHandlers();
    view.report([{ target: list, isIntersecting: true }]);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['third.js']);
  });
});

describe('hover and focus', () => {
  test.each(['pointerover', 'focusin'])(
    "%s on an element preloads its handlers and its ancestors' next",
    async (eventName) => {
      const document = installBrowserGlobals();
      Object.assign(globalThis, { MessageChannel: undefined });
      vi.spyOn(performance, 'now').mockReturnValue(0);
      vi.resetModules();
      await installTestPlatform();
      const getListener = listenerFor(document, eventName);
      const card = elementWith({ 'q-e:click': 'second.js#s_card' });
      const button = elementWith({ 'q-e:click': 'third.js#s_button' });

      await loadGraphOfThreeHandlers(2);
      getListener()(intentOn(button, card, document));
      await vi.runAllTimersAsync();

      expect(linkNames(document)).toEqual(['second.js', 'third.js']);
    }
  );

  test('the pointer moving inside the same element sends one hint', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { bundles } = await import('./queue');
    const getListener = listenerFor(document, 'pointerover');
    const card = elementWith({ 'q-e:click': 'third.js#s_card' });
    const label = elementWith({});
    const icon = elementWith({});

    await loadGraphOfThreeHandlers();
    getListener()(intentOn(label, card, document));
    await vi.runAllTimersAsync();
    const hintOrder = bundles.get('third.js')!.$hintOrder$;
    getListener()(intentOn(icon, card, document));
    await vi.runAllTimersAsync();

    expect(bundles.get('third.js')!.$hintOrder$).toBe(hintOrder);
  });

  test('pointerover on a button inside a q-e:qvisible element preloads the click handler, not the visible task', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const getListener = listenerFor(document, 'pointerover');
    const section = elementWith({ 'q-e:qvisible': 'second.js#s_visible' });
    const button = elementWith({ 'q-e:click': 'third.js#s_click' });

    await loadGraphOfThreeHandlers(2);
    getListener()(intentOn(button, section, document));
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['third.js', 'first.js']);
  });
});

describe('latest hint first', () => {
  test('a later speculative hint is preloaded before an earlier one of the same priority', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['a.js', 'b.js', 'c.js']);
    preload('a.js', 0.9);
    preload('b.js', 0.9);
    preload('c.js', 0.9);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['c.js', 'b.js', 'a.js']);
  });

  test('hinting a queued bundle again moves it to the front of its priority', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['a.js', 'b.js', 'c.js']);
    preload('a.js', 0.9);
    preload('b.js', 0.9);
    preload('c.js', 0.9);
    preload('a.js', 0.9);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['a.js', 'c.js', 'b.js']);
  });

  test('a later hint brings what its bundle imports to the front with it', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['a.js', 2, 'a-import.js', 'b.js', 5, 'b-import.js']);
    preload('a.js', 0.9);
    preload('b.js', 0.9);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['b.js', 'b-import.js', 'a.js', 'a-import.js']);
  });

  test('hinting a queued bundle again brings what it imports to the front too', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['a.js', 2, 'a-import.js', 'b.js']);
    preload('a.js', 0.9);
    preload('b.js', 0.9);
    preload('a.js', 0.9);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['a.js', 'a-import.js', 'b.js']);
  });

  test('a weaker hint does not move a bundle ahead of its equals', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();

    initPreloader(['a.js', 'b.js']);
    preload('a.js', 0.9);
    preload('b.js', 0.9);
    preload('a.js', 0.6);
    vi.runAllTimers();

    expect(linkNames(document)).toEqual(['b.js', 'a.js']);
  });

  test('an import shared by two chunks hinted before the bundle graph loaded keeps the later hint', async () => {
    const { document, preload, deliverGraph } = await preloadBeforeGraph();

    preload('a.js', 0.9);
    preload('b.js', 0.9);
    preload('c.js', 0.9);
    preload('a.js', 0.9);
    await vi.runAllTimersAsync();
    await deliverGraph(
      graphOf({
        'a.js': { imports: ['shared.js'] },
        'b.js': { imports: ['shared.js'] },
        'c.js': {},
        'shared.js': {},
      })
    );

    expect(linkNames(document)).toEqual(['a.js', 'shared.js', 'c.js', 'b.js']);
  });

  test('hinting a.js again once it and a-import.js have loaded leaves a-import.js untouched', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { initPreloader, preload } = await importAndResetState();
    const { bundles } = await import('./queue');

    initPreloader(['a.js', 2, 'a-import.js']);
    preload('a.js', 0.9);
    vi.runAllTimers();
    loadLinks(document);
    vi.runAllTimers();
    const hintOrder = bundles.get('a-import.js')!.$hintOrder$;
    preload('a.js', 0.9);
    vi.runAllTimers();

    expect(bundles.get('a-import.js')!.$hintOrder$).toBe(hintOrder);
  });

  test('hinting a loaded a.js again still moves its queued a-import.js ahead of c.js', async () => {
    const document = installBrowserGlobals();
    Object.assign(globalThis, { MessageChannel: undefined });
    vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.resetModules();
    await installTestPlatform();
    const { loadBundleGraph } = await import('./bundle-graph');
    const { preload } = await import('./queue');
    const graph = {
      text: async () => JSON.stringify(['a.js', 2, 'a-import.js', 'b.js', 'c.js']),
    };
    loadBundleGraph('/build/', Promise.resolve(graph as Response), { P: 1 });

    preload('a.js', 0.9);
    await vi.runAllTimersAsync();
    preload('b.js', 0.9);
    await vi.runAllTimersAsync();
    loadLinks(document);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual(['b.js']);
    preload('c.js', 0.9);
    preload('a.js', 0.9);
    await vi.runAllTimersAsync();
    loadLinks(document);
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['a-import.js']);
  });
});

const importPreloaderInBrowser = async () => {
  const document = installBrowserGlobals();
  Object.assign(globalThis, { MessageChannel: undefined });
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.resetModules();
  await installTestPlatform();
  const { loadBundleGraph } = await import('./bundle-graph');
  const { preload } = await import('./queue');
  return { document, loadBundleGraph, preload };
};

const graphResponseOf = (serializedGraph: (string | number)[]) => {
  const text = vi.fn(async () => JSON.stringify(serializedGraph));
  return { text, response: Promise.resolve({ text } as unknown as Response) };
};

const deferredGraphResponseOf = (serializedGraph: (string | number)[]) => {
  let arrive!: () => void;
  const response = new Promise<Response>((resolve) => {
    arrive = () => resolve({ text: async () => JSON.stringify(serializedGraph) } as Response);
  });
  return { response, arrive };
};

const linkPaths = (document: Document) =>
  Array.from(document.head.querySelectorAll('link'), (link) => new URL(link.href).pathname);

const watchersOn = (document: Document) => {
  const scan = vi.spyOn(document, 'evaluate');
  const listen = vi.spyOn(document, 'addEventListener');
  return () => ({
    inViewScans: scan.mock.calls.length,
    pointeroverListeners: listen.mock.calls.filter(([name]) => name === 'pointerover').length,
  });
};

describe('a second start, after one before the page loaded', () => {
  test("lets the held speculative preloads go: loadBundleGraph with {P:0}, preload('a.js', 0.8), then {P:1} links a.js", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const { response } = graphResponseOf(['a.js']);

    loadBundleGraph('/build/', response, { P: 0 });
    preload('a.js', 0.8);
    await vi.runAllTimersAsync();
    expect(linkNames(document)).toEqual([]);
    loadBundleGraph('/build/', response, { P: 1 });
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['a.js']);
  });

  test("doesn't load the bundle graph again: loadBundleGraph twice reads the graph's response once", async () => {
    const { loadBundleGraph } = await importPreloaderInBrowser();
    const { text, response } = graphResponseOf(['a.js']);

    loadBundleGraph('/build/', response, { P: 0 });
    await vi.runAllTimersAsync();
    loadBundleGraph('/build/', response, { P: 1 });
    await vi.runAllTimersAsync();

    expect(text).toHaveBeenCalledOnce();
  });

  test("another container's bundle graph is loaded too: loadBundleGraph('/a/', graphA) then ('/b/', graphB), preload('b.js', 1) links /b/b.js and /b/b-import.js", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();

    loadBundleGraph('/a/', graphResponseOf(['a.js']).response, { P: 0 });
    loadBundleGraph('/b/', graphResponseOf(['b.js', 2, 'b-import.js']).response, { P: 0 });
    await vi.runAllTimersAsync();
    preload('b.js', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/b/b-import.js', '/b/b.js']);
  });

  test("the latest container's bundle graph wins whatever arrives first: graphB arrives before graphA, preload('b.js', 1) still links /b/b.js and /b/b-import.js", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const graphA = deferredGraphResponseOf(['a.js']);
    const graphB = deferredGraphResponseOf(['b.js', 2, 'b-import.js']);

    loadBundleGraph('/a/', graphA.response, { P: 0 });
    loadBundleGraph('/b/', graphB.response, { P: 0 });
    graphB.arrive();
    await vi.runAllTimersAsync();
    graphA.arrive();
    await vi.runAllTimersAsync();
    preload('b.js', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/b/b-import.js', '/b/b.js']);
  });

  test('speculative preloads wait for the current container after an earlier graph fetch fails', async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    let rejectOldGraph!: (reason: Error) => void;
    const oldGraph = new Promise<Response>((_, reject) => {
      rejectOldGraph = reject;
    });
    const currentGraph = deferredGraphResponseOf(['entry.js', 2, 'dependency.js']);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    loadBundleGraph('/old/', oldGraph, { P: 2 });
    loadBundleGraph('/current/', currentGraph.response, { P: 2 });
    preload('entry.js', 0.8);
    rejectOldGraph(new Error('old graph request failed'));
    await vi.runAllTimersAsync();

    expect(linkPaths(document)).toEqual([]);

    currentGraph.arrive();
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/current/dependency.js', '/current/entry.js']);
  });

  test('a queued graph replay cannot release preloads after another container starts', async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const oldGraph = deferredGraphResponseOf(['first/', 'entry.js']);
    const currentGraph = deferredGraphResponseOf(['entry.js', 2, 'dependency.js']);
    let now = 0;

    loadBundleGraph('/old/', oldGraph.response, { P: 2 });
    preload('first/', 0.8);
    preload('entry.js', 0.8);
    vi.mocked(performance.now).mockImplementation(() => (now += 11));
    oldGraph.arrive();
    await flushPromises();

    loadBundleGraph('/current/', currentGraph.response, { P: 2 });
    await vi.runAllTimersAsync();

    expect(linkPaths(document)).toEqual([]);

    currentGraph.arrive();
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/current/dependency.js', '/current/entry.js']);
  });

  test("a container that starts again after another one reuses its bundle graph: loadBundleGraph('/a/', graphA), ('/b/', graphB), then ('/a/', graphA) reads graphA's response once, and preload('a.js', 1) links /a/a.js and /a/a-import.js", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const graphA = graphResponseOf(['a.js', 2, 'a-import.js']);
    const graphB = graphResponseOf(['b.js']);

    loadBundleGraph('/a/', graphA.response, { P: 0 });
    loadBundleGraph('/b/', graphB.response, { P: 0 });
    loadBundleGraph('/a/', graphA.response, { P: 0 });
    await vi.runAllTimersAsync();
    preload('a.js', 1);
    await vi.runAllTimersAsync();

    expect(graphA.text).toHaveBeenCalledOnce();
    expect(linkPaths(document).sort()).toEqual(['/a/a-import.js', '/a/a.js']);
  });

  test("a start with no bundle graph keeps the one still loading: loadBundleGraph('/build/', graph) then loadBundleGraph('/build/'), preload('a.js', 0.8) links a.js once the graph arrives", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const graph = deferredGraphResponseOf(['a.js']);

    loadBundleGraph('/build/', graph.response, { P: 1 });
    loadBundleGraph('/build/');
    preload('a.js', 0.8);
    graph.arrive();
    await vi.runAllTimersAsync();

    expect(linkNames(document)).toEqual(['a.js']);
  });

  test('handlers are watched once speculative preloads may go: {P:0} starts no in-view scan and no pointerover listener, then {P:1} starts both', async () => {
    const { document, loadBundleGraph } = await importPreloaderInBrowser();
    const { response } = graphResponseOf(['a.js']);
    const countWatchers = watchersOn(document);

    loadBundleGraph('/build/', response, { P: 0 });
    expect(countWatchers()).toEqual({ inViewScans: 0, pointeroverListeners: 0 });
    loadBundleGraph('/build/', response, { P: 1 });

    expect(countWatchers()).toEqual({ inViewScans: 1, pointeroverListeners: 1 });
  });

  test('handlers are watched once: {P:1} twice starts one in-view scan and one pointerover listener', async () => {
    const { document, loadBundleGraph } = await importPreloaderInBrowser();
    const { response } = graphResponseOf(['a.js']);
    const countWatchers = watchersOn(document);

    loadBundleGraph('/build/', response, { P: 1 });
    loadBundleGraph('/build/', response, { P: 1 });

    expect(countWatchers()).toEqual({ inViewScans: 1, pointeroverListeners: 1 });
  });
});

describe('bundle graph slices', () => {
  test("merges a second slice of the same base: loadBundleGraph('/build/', base) then ('/build/', about), preload(['base.js', 'about.js'], 1) links both and their imports", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();

    loadBundleGraph('/build/', graphResponseOf(['base.js', 2, 'base-import.js']).response);
    loadBundleGraph('/build/', graphResponseOf(['about.js', 2, 'about-import.js']).response);
    await vi.runAllTimersAsync();
    preload(['base.js', 'about.js'], 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual([
      '/build/about-import.js',
      '/build/about.js',
      '/build/base-import.js',
      '/build/base.js',
    ]);
  });

  test("merges slices whatever order they arrive in: about arriving before base, preload('base.js', 1) still links base.js and its import", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const baseSlice = deferredGraphResponseOf(['base.js', 2, 'base-import.js']);
    const aboutSlice = deferredGraphResponseOf(['about.js', 2, 'about-import.js']);

    loadBundleGraph('/build/', baseSlice.response);
    loadBundleGraph('/build/', aboutSlice.response);
    aboutSlice.arrive();
    await vi.runAllTimersAsync();
    baseSlice.arrive();
    await vi.runAllTimersAsync();
    preload('base.js', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/build/base-import.js', '/build/base.js']);
  });

  test("a chunk hinted while its slice loads waits for that slice: base arrived, about pending, preload('about.js', 0.8) links about.js with its import once about arrives", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const aboutSlice = deferredGraphResponseOf(['about.js', 2, 'about-import.js']);

    loadBundleGraph('/build/', graphResponseOf(['base.js']).response, { P: 2 });
    loadBundleGraph('/build/', aboutSlice.response, { P: 2 });
    await vi.runAllTimersAsync();
    preload('about.js', 0.8);
    await vi.runAllTimersAsync();
    expect(linkPaths(document)).toEqual([]);

    aboutSlice.arrive();
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/build/about-import.js', '/build/about.js']);
  });

  test("a failed slice doesn't hold the others: about's fetch rejects, preload('base.js', 0.8) still links base.js and its import", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    loadBundleGraph('/build/', graphResponseOf(['base.js', 2, 'base-import.js']).response, {
      P: 2,
    });
    loadBundleGraph('/build/', Promise.reject(new Error('about slice failed')), { P: 2 });
    preload('base.js', 0.8);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/build/base-import.js', '/build/base.js']);
  });

  test("a slice for an old base never joins the new one: '/a/' about arrives after loadBundleGraph('/b/', base), preload('about.js', 1) links nothing", async () => {
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const oldAboutSlice = deferredGraphResponseOf(['about.js', 2, 'about-import.js']);

    loadBundleGraph('/a/', oldAboutSlice.response);
    loadBundleGraph('/b/', graphResponseOf(['base.js']).response);
    await vi.runAllTimersAsync();
    oldAboutSlice.arrive();
    await vi.runAllTimersAsync();
    preload('about.js', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document)).toEqual([]);
  });
});

describe('fetching bundle graph slices', () => {
  const SLICES = '/build/graph/';

  /** Serves slices by file name; a missing one is a 404, a `null` one a network failure */
  const serveGraphSlices = (slices: Record<string, (string | number)[] | null>) => {
    const fetch = vi.fn(async (url: string) => {
      const slice = slices[url.slice(SLICES.length)];
      if (slice === null) {
        throw new TypeError('Failed to fetch');
      }
      return slice
        ? ({ ok: true, text: async () => JSON.stringify(slice) } as Response)
        : ({ ok: false, status: 404, text: async () => 'Not found' } as Response);
    });
    vi.stubGlobal('fetch', fetch);
    const fetchesOf = (fileName: string) =>
      fetch.mock.calls.filter(([url]) => url === SLICES + fileName).length;
    return { fetch, fetchesOf };
  };

  const blogSlice = ['blog/', -1, 3, 'blog.js', 5, 'blog-import.js'];
  const restSlice = ['lazy.js', 2, 'lazy-import.js'];

  const startWithBase = async () => {
    const preloader = await importPreloaderInBrowser();
    preloader.loadBundleGraph(
      '/build/',
      graphResponseOf(['base.js', 2, 'base-import.js']).response,
      { P: 2, S: SLICES }
    );
    await vi.runAllTimersAsync();
    return preloader;
  };

  test("fetches a route's slice the first time its key is hinted: preload('blog/', 0.8) fetches blog~2F.json, then links blog.js and its import", async () => {
    const { fetchesOf } = serveGraphSlices({ 'blog~2F.json': blogSlice });
    const { document, preload } = await startWithBase();

    preload('blog/', 0.8);
    await vi.runAllTimersAsync();

    expect(fetchesOf('blog~2F.json')).toBe(1);
    expect(linkPaths(document).sort()).toEqual(['/build/blog-import.js', '/build/blog.js']);
  });

  test("fetches a route's slice once however often its key is hinted: preload('blog/') twice makes one fetch", async () => {
    const { fetchesOf } = serveGraphSlices({ 'blog~2F.json': blogSlice });
    const { preload } = await startWithBase();

    preload('blog/', 0.8);
    preload('blog/', 0.8);
    await vi.runAllTimersAsync();
    preload('blog/', 1);
    await vi.runAllTimersAsync();

    expect(fetchesOf('blog~2F.json')).toBe(1);
  });

  test("a hint at priority 0 only fetches the graph: preload('blog/', 0) fetches blog~2F.json and links nothing, then preload('blog/', 1) links blog.js and its import with no other request", async () => {
    const { fetch, fetchesOf } = serveGraphSlices({ 'blog~2F.json': blogSlice });
    const { document, preload } = await startWithBase();

    preload('blog/', 0);
    await vi.runAllTimersAsync();
    expect(fetchesOf('blog~2F.json')).toBe(1);
    expect(linkPaths(document)).toEqual([]);

    preload('blog/', 1);
    await vi.runAllTimersAsync();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(linkPaths(document).sort()).toEqual(['/build/blog-import.js', '/build/blog.js']);
  });

  test("fetches nothing for a name the graph knows: preload('base.js', 1) makes no request", async () => {
    const { fetch } = serveGraphSlices({});
    const { preload } = await startWithBase();

    preload('base.js', 1);
    await vi.runAllTimersAsync();

    expect(fetch).not.toHaveBeenCalled();
  });

  test("fetches the rest slice once for a chunk no slice knows, then preloads it with its imports: preload('lazy.js', 1) fetches @rest.json and links lazy.js and lazy-import.js", async () => {
    const { fetch, fetchesOf } = serveGraphSlices({ '@rest.json': restSlice });
    const { document, preload } = await startWithBase();

    preload('lazy.js', 1);
    preload('other-lazy.js', 1);
    await vi.runAllTimersAsync();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetchesOf('@rest.json')).toBe(1);
    expect(linkPaths(document)).toContain('/build/lazy-import.js');
  });

  test("preloads a chunk alone when the rest slice can't load: @rest.json gives a 404, and lazy.js is still linked", async () => {
    serveGraphSlices({});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { document, preload } = await startWithBase();

    preload('lazy.js', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document)).toEqual(['/build/lazy.js']);
  });

  test("tries a slice again after a network failure: blog/'s first fetch fails, and the next preload('blog/') fetches it again", async () => {
    const slices: Record<string, (string | number)[] | null> = { 'blog~2F.json': null };
    const { fetchesOf } = serveGraphSlices(slices);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { document, preload } = await startWithBase();

    preload('blog/', 0.8);
    await vi.runAllTimersAsync();
    slices['blog~2F.json'] = blogSlice;
    preload('blog/', 0.8);
    await vi.runAllTimersAsync();

    expect(fetchesOf('blog~2F.json')).toBe(2);
    expect(linkPaths(document).sort()).toEqual(['/build/blog-import.js', '/build/blog.js']);
  });

  test("doesn't fetch a slice again after an HTTP error: blog/'s slice gives a 404, and the next preload('blog/') makes no request", async () => {
    const { fetchesOf } = serveGraphSlices({});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { preload } = await startWithBase();

    preload('blog/', 0.8);
    await vi.runAllTimersAsync();
    preload('blog/', 1);
    await vi.runAllTimersAsync();

    expect(fetchesOf('blog~2F.json')).toBe(1);
  });

  test("waits for the page's slices before fetching another: preload('blog/', 0.8) while base loads fetches nothing until base arrives, then blog~2F.json once", async () => {
    const { fetchesOf } = serveGraphSlices({ 'blog~2F.json': blogSlice });
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const baseSlice = deferredGraphResponseOf(['base.js']);

    preload('blog/', 0.8);
    loadBundleGraph('/build/', baseSlice.response, { P: 4, S: SLICES });
    await vi.runAllTimersAsync();
    expect(fetchesOf('blog~2F.json')).toBe(0);

    baseSlice.arrive();
    await vi.runAllTimersAsync();

    expect(fetchesOf('blog~2F.json')).toBe(1);
    expect(linkPaths(document).sort()).toEqual(['/build/blog-import.js', '/build/blog.js']);
  });

  test("fetches no slice for a key the page's slices hold: preload('blog/', 0) while they load, then blog/ arrives inline, makes no request", async () => {
    const { fetch } = serveGraphSlices({});
    const { loadBundleGraph, preload } = await importPreloaderInBrowser();
    const pageSlices = deferredGraphResponseOf(blogSlice);

    preload('blog/', 0);
    loadBundleGraph('/build/', pageSlices.response, { P: 4, S: SLICES });
    pageSlices.arrive();
    await vi.runAllTimersAsync();

    expect(fetch).not.toHaveBeenCalled();
  });

  test("loads the page's slices from one response: l('/build/', [base, Layout]) knows the names of both", async () => {
    serveGraphSlices({});
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const responses = Promise.all(
      [['base.js', 2, 'base-import.js'], ['layout.js']].map(
        (slice) => ({ ok: true, text: async () => JSON.stringify(slice) }) as Response
      )
    );

    loadBundleGraph('/build/', responses as any, { P: 2, S: SLICES });
    preload(['base.js', 'layout.js'], 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual([
      '/build/base-import.js',
      '/build/base.js',
      '/build/layout.js',
    ]);
  });

  test("loads the graph a page inlines with its slices: l('/build/', [base, inline blog/ graph]) knows blog.js and its import", async () => {
    serveGraphSlices({});
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const responses = Promise.all([
      { ok: true, text: async () => JSON.stringify(['base.js']) } as Response,
      blogSlice,
    ]);

    loadBundleGraph('/build/', responses as any, { P: 2, S: SLICES });
    preload('blog/', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/build/blog-import.js', '/build/blog.js']);
  });

  test("loads the slices that arrived when another failed: l('/build/', [base, 0]) knows base.js and its import", async () => {
    serveGraphSlices({});
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const responses = Promise.all([
      { ok: true, text: async () => JSON.stringify(['base.js', 2, 'base-import.js']) } as Response,
      0,
    ]);

    loadBundleGraph('/build/', responses as any, { P: 2, S: SLICES });
    preload('base.js', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual(['/build/base-import.js', '/build/base.js']);
  });

  /** Blog/'s slice, naming base.js only as an entry of the base slice */
  const blogSliceOnBase = ['base.js', ENTRY_ELSEWHERE_MARKER, 'blog/', -1, 5, 'blog.js', 0];

  test("a slice names the base slice's entries without repeating them: preload('blog/', 1) links blog.js, base.js and base.js's import", async () => {
    serveGraphSlices({ 'blog~2F.json': blogSliceOnBase });
    const { document, preload } = await startWithBase();

    preload('blog/', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document).sort()).toEqual([
      '/build/base-import.js',
      '/build/base.js',
      '/build/blog.js',
    ]);
  });

  test("a slice that arrives before the base slice keeps the base's entries: blog/'s slice first, then preload('base.js', 1) still links base.js's import", async () => {
    const { fetchesOf } = serveGraphSlices({ 'blog~2F.json': blogSliceOnBase });
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const baseSlice = deferredGraphResponseOf(['base.js', 2, 'base-import.js']);

    preload('blog/', 0);
    loadBundleGraph('/build/', baseSlice.response, { P: 2, S: SLICES });
    await vi.runAllTimersAsync();
    baseSlice.arrive();
    await vi.runAllTimersAsync();
    preload('base.js', 1);
    await vi.runAllTimersAsync();

    expect(fetchesOf('@rest.json')).toBe(0);
    expect(linkPaths(document).sort()).toEqual(['/build/base-import.js', '/build/base.js']);
  });

  test("waits for the slices still loading before fetching the rest slice: with blog/'s slice pending, preload('lazy.js', 1) fetches @rest.json only once blog/'s slice arrived", async () => {
    let arriveBlogSlice!: () => void;
    const fetch = vi.fn((url: string) =>
      url.endsWith('blog~2F.json')
        ? new Promise<Response>((resolve) => {
            arriveBlogSlice = () =>
              resolve({ ok: true, text: async () => JSON.stringify(blogSlice) } as Response);
          })
        : Promise.resolve({ ok: true, text: async () => JSON.stringify(restSlice) } as Response)
    );
    vi.stubGlobal('fetch', fetch);
    const { preload } = await startWithBase();

    preload('blog/', 0);
    preload('lazy.js', 1);
    await vi.runAllTimersAsync();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([SLICES + 'blog~2F.json']);

    arriveBlogSlice();
    await vi.runAllTimersAsync();

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      SLICES + 'blog~2F.json',
      SLICES + '@rest.json',
    ]);
  });

  test("skips a dependency no slice holds: with the base slice failed, preload('blog/', 1) still links blog.js", async () => {
    serveGraphSlices({});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    const responses = Promise.all([
      0,
      { ok: true, text: async () => JSON.stringify(blogSliceOnBase) } as Response,
    ]);

    loadBundleGraph('/build/', responses as any, { P: 2, S: SLICES });
    await vi.runAllTimersAsync();
    preload('blog/', 1);
    await vi.runAllTimersAsync();

    expect(linkPaths(document)).toContain('/build/blog.js');
  });

  test("holds speculative preloads while a route's slice loads, but not highest-priority ones: with blog/'s slice pending, base.js at 1 links at once and other.js at 0.8 waits", async () => {
    let arriveBlogSlice!: () => void;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          arriveBlogSlice = () =>
            resolve({ ok: true, text: async () => JSON.stringify(blogSlice) } as Response);
        })
    );
    vi.stubGlobal('fetch', fetch);
    const { document, loadBundleGraph, preload } = await importPreloaderInBrowser();
    loadBundleGraph('/build/', graphResponseOf(['base.js', 'other.js']).response, {
      P: 2,
      S: SLICES,
    });
    await vi.runAllTimersAsync();

    preload('blog/', 0.8);
    preload('other.js', 0.8);
    preload('base.js', 1);
    await vi.runAllTimersAsync();
    expect(linkPaths(document)).toEqual(['/build/base.js']);

    arriveBlogSlice();
    document.head.querySelector('link')!.onload!({} as Event);
    await vi.runAllTimersAsync();

    expect(linkPaths(document)).toContain('/build/other.js');
  });
});
