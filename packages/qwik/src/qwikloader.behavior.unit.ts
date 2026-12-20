import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QwikEvContainerReady } from './core/shared/utils/markers';
import { describe, expect, test, vi } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const qwikLoader = readFileSync(resolve(__dirname, '../dist/qwikloader.debug.js'), 'utf-8');

type Listener = {
  handler: (ev: any) => unknown;
  options: {
    capture: boolean;
    passive: boolean;
  };
};
type QwikEventItem = string | typeof QwikEvContainerReady;

function createEventTarget() {
  const listeners = new Map<string, Listener[]>();
  return {
    listeners,
    addEventListener: vi.fn(
      (
        eventName: string,
        handler: (ev: any) => unknown,
        options: { capture: boolean; passive: boolean }
      ) => {
        const registrations = listeners.get(eventName) ?? [];
        registrations.push({ handler, options });
        listeners.set(eventName, registrations);
      }
    ),
    removeEventListener: vi.fn((eventName: string, handler: (ev: any) => unknown) => {
      const registrations = listeners.get(eventName) ?? [];
      listeners.set(
        eventName,
        registrations.filter((registration) => registration.handler !== handler)
      );
    }),
    dispatchEvent: vi.fn((ev: any) => {
      const registrations = listeners.get(ev.type) ?? [];
      for (let i = 0; i < registrations.length; i++) {
        registrations[i]!.handler(ev);
      }
      return true;
    }),
    querySelectorAll: vi.fn(() => [] as any[]),
  };
}

const importHandler = (href: string) => import(/* @vite-ignore */ href.replace('%2C', ','));

function bootLoader(document: any, window: any, load: typeof importHandler) {
  const loaderScript = qwikLoader.replace(/\bimport\(/g, '__import__(');
  const CustomEventImpl = class<T = unknown> {
    type: string;
    detail: T | undefined;

    constructor(type: string, init?: { detail?: T }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  const IntersectionObserverImpl = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();

    constructor(cb: Function) {
      window.__qwikLoaderIntersect = cb;
    }
  };
  const CSSImpl = {
    escape: (value: string) => value.replaceAll(':', '\\:'),
  };

  // eslint-disable-next-line no-new-func
  new Function(
    'window',
    'document',
    'CustomEvent',
    'IntersectionObserver',
    'CSS',
    'performance',
    '__import__',
    loaderScript
  )(window, document, CustomEventImpl, IntersectionObserverImpl, CSSImpl, { now: () => 1 }, load);
}

function createLoaderEnvironment(initialEvents: QwikEventItem[], load = importHandler) {
  const doc = createEventTarget() as any;
  doc.readyState = 'loading';
  doc.baseURI = 'http://qwik.dev/';
  doc.body = { lastElementChild: null };
  doc.documentElement = {};

  const win = createEventTarget() as any;
  win._qwikEv = [...initialEvents];
  win.requestIdleCallback = undefined;
  win.setTimeout = vi.fn();

  bootLoader(doc, win, load);

  return { doc, win };
}

function getSingleListener(target: ReturnType<typeof createEventTarget>, eventName: string) {
  const registrations = target.listeners.get(eventName);
  expect(registrations).toBeDefined();
  expect(registrations).toHaveLength(1);
  return registrations![0]!;
}

function getListeners(target: ReturnType<typeof createEventTarget>, eventName: string) {
  const registrations = target.listeners.get(eventName);
  expect(registrations).toBeDefined();
  return registrations!;
}

function createMockElement(
  parentElement: any,
  attrs: Record<string, string | boolean>,
  handler?: (ev: any, element: any) => unknown,
  scopedKebabName = 'e:click'
) {
  const attributeMap = new Map<string, string>();
  for (const [name, value] of Object.entries(attrs)) {
    if (value === true) {
      attributeMap.set(name, '');
    } else if (typeof value === 'string') {
      attributeMap.set(name, value);
    }
  }

  const element: any = {
    nodeType: 1,
    parentElement,
    isConnected: true,
    getAttribute: (name: string) => attributeMap.get(name) ?? null,
    hasAttribute: (name: string) => attributeMap.has(name),
    removeAttribute: (name: string) => attributeMap.delete(name),
    closest: (selector: string) => {
      let current = element as any;
      while (current) {
        if (selector === 'q\\:template' && current.tagName === 'Q:TEMPLATE') {
          return current;
        }
        if (
          selector === '[q\\:container]:not([q\\:container=html]):not([q\\:container=text])' &&
          current.hasAttribute('q:container') &&
          current.getAttribute('q:container') !== 'html' &&
          current.getAttribute('q:container') !== 'text'
        ) {
          return current;
        }
        current = current.parentElement;
      }
      return null;
    },
  };

  if (handler) {
    element._qDispatch = {
      [scopedKebabName]: handler,
    };
  }

  return element;
}

function createMockEvent(target: any, type = 'click', overrides: Partial<any> = {}) {
  return {
    type,
    target,
    bubbles: true,
    cancelBubble: false,
    defaultPrevented: false,
    stopPropagation() {
      this.cancelBubble = true;
    },
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...overrides,
  };
}

/** Delivers an event from an element through window and document, in DOM phase order. */
function dispatchFromElement(doc: any, win: any, ev: any) {
  const deliver = (target: ReturnType<typeof createEventTarget>, capture: boolean) => {
    if (ev.cancelBubble) {
      return;
    }
    const listeners = target.listeners.get(ev.type) ?? [];
    for (let i = 0; i < listeners.length; i++) {
      if (listeners[i].options.capture === capture) {
        listeners[i].handler(ev);
      }
    }
  };
  deliver(win, true);
  deliver(doc, true);
  if (ev.bubbles) {
    deliver(doc, false);
    deliver(win, false);
  }
}

async function flushQueuedTasks() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

describe('qwikloader behavior', () => {
  test.each([
    ['d:qinit', 'q-d:qinit', '_qInit'],
    ['d:qidle', 'q-d:qidle', '_qIdle'],
  ])('defers %s inside an unclaimed projection', async (eventName, attributeName, markerName) => {
    const { doc, win } = createLoaderEnvironment([eventName]);
    const handler = vi.fn();
    const template = createMockElement(null, {});
    template.tagName = 'Q:TEMPLATE';
    const element = createMockElement(template, { [attributeName]: true }, handler, eventName);
    doc.querySelectorAll.mockReturnValue([element]);
    win.setTimeout.mockImplementation((callback: () => void) => callback());

    doc.readyState = 'complete';
    getSingleListener(doc, 'readystatechange').handler(createMockEvent(doc, 'readystatechange'));
    await flushQueuedTasks();

    expect(handler).not.toHaveBeenCalled();
    expect(element.hasAttribute(attributeName)).toBe(true);
    expect(template[markerName]).toBe(true);

    element.parentElement = null;
    template[markerName] = false;
    win._qwikEv.push(eventName);
    await flushQueuedTasks();

    expect(handler).toHaveBeenCalledOnce();
    expect(element.hasAttribute(attributeName)).toBe(false);
  });

  test('registers listeners for each scope and supports late event registration', () => {
    const { doc, win } = createLoaderEnvironment([
      'e:click',
      'ep:touchstart',
      'd:scroll',
      'wp:resize',
    ]);

    expect(getSingleListener(doc, 'click').options).toEqual({
      capture: true,
      passive: false,
    });
    expect(getSingleListener(doc, 'touchstart').options).toEqual({
      capture: true,
      passive: true,
    });
    const bothPhases = (passive: boolean) => [
      { capture: true, passive },
      { capture: false, passive },
    ];
    const options = (target: any, eventName: string) =>
      getListeners(target, eventName).map((listener) => listener.options);
    expect(options(doc, 'scroll')).toEqual(bothPhases(false));
    expect(options(win, 'resize')).toEqual(bothPhases(true));
    expect(getSingleListener(doc, 'readystatechange').options).toEqual({
      capture: false,
      passive: false,
    });

    win._qwikEv.push('w:keyup');

    expect(options(win, 'keyup')).toEqual(bothPhases(false));

    win._qwikEv.push('dp:scroll');

    expect(options(doc, 'scroll').slice(2)).toEqual(bothPhases(true));

    const shadowRoot = createEventTarget() as any;
    win._qwikEv.push(shadowRoot);

    expect(options(shadowRoot, 'scroll')).toEqual([...bothPhases(false), ...bothPhases(true)]);

    win._qwikEv.push('dp:keyup');

    expect(options(shadowRoot, 'keyup')).toEqual(bothPhases(true));
  });

  test('#8901 escapes colons in document event selectors', () => {
    const { doc } = createLoaderEnvironment(['d:qwik:foo']);
    const handler = vi.fn();
    doc.querySelectorAll.mockReturnValue([createMockElement(null, {}, handler, 'd:qwik:foo')]);

    doc.dispatchEvent(createMockEvent(doc, 'qwik:foo'));

    expect(doc.querySelectorAll).toHaveBeenCalledWith('[q-d\\:qwik\\:foo]');
    expect(handler).toHaveBeenCalledOnce();
  });

  test('dispatches capture handlers before bubbling handlers without double-running', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const root = createMockElement(
      null,
      {
        'capture:click': true,
      },
      () => logs.push('root capture')
    );
    const parent = createMockElement(
      root,
      {
        'capture:click': true,
      },
      () => logs.push('parent capture')
    );
    const child = createMockElement(parent, {}, () => logs.push('child bubble'));

    await getSingleListener(doc, 'click').handler(createMockEvent(child));

    expect(logs).toEqual(['root capture', 'parent capture', 'child bubble']);
  });

  test('stops propagation after a capture handler calls stopPropagation', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const root = createMockElement(
      null,
      {
        'capture:click': true,
      },
      () => logs.push('root capture')
    );
    const parent = createMockElement(
      root,
      {
        'capture:click': true,
      },
      (ev) => {
        logs.push('parent capture');
        ev.stopPropagation();
      }
    );
    const child = createMockElement(parent, {}, () => logs.push('child bubble'));

    await getSingleListener(doc, 'click').handler(createMockEvent(child));

    expect(logs).toEqual(['root capture', 'parent capture']);
  });

  test('runs passive handlers after a non-passive handler stops propagation: a passive touchstart on a canvas still runs when its parent stops touchstart', () => {
    const { doc, win } = createLoaderEnvironment(['e:touchstart', 'ep:touchstart']);
    const logs: string[] = [];
    const parent = createMockElement(
      null,
      { 'stoppropagation:touchstart': true },
      () => logs.push('parent'),
      'e:touchstart'
    );
    const canvas = createMockElement(parent, {}, () => logs.push('canvas'), 'ep:touchstart');

    dispatchFromElement(doc, win, createMockEvent(canvas, 'touchstart'));

    expect(logs).toEqual(['parent', 'canvas']);
  });

  test('stops propagation for async bubbling handlers when stoppropagation attribute is set', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const root = createMockElement(null, {}, () => logs.push('root bubble'));
    const child = createMockElement(
      root,
      {
        'stoppropagation:click': true,
      },
      async () => {
        logs.push('child bubble');
      }
    );

    await getSingleListener(doc, 'click').handler(createMockEvent(child));

    expect(logs).toEqual(['child bubble']);
  });

  const stopLogHandlerQrl = (label: string) =>
    `data:text/javascript;charset=utf-8,${encodeURIComponent(
      `export const handler = () => globalThis.__qwikLoaderStopLogs.push(${JSON.stringify(label)});`
    )}#handler#`;

  test('runs the deferred ancestor when a deferred (importing) handler does not stop', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderStopLogs;
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const parent = createMockElement(container, {
      'q-e:click': stopLogHandlerQrl('parent bubble'),
    });
    const child = createMockElement(parent, { 'q-e:click': stopLogHandlerQrl('child run') });

    (globalThis as any).__qwikLoaderStopLogs = logs;
    try {
      getSingleListener(doc, 'click').handler(createMockEvent(child));
      await vi.waitFor(() => {
        expect(logs).toEqual(['child run', 'parent bubble']);
      });
    } finally {
      (globalThis as any).__qwikLoaderStopLogs = previousLogs;
    }
  });

  test('runs the later deferred bubble handler when a deferred (importing) capture handler does not stop', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderStopLogs;
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const capturer = createMockElement(container, {
      'capture:click': true,
      'q-e:click': stopLogHandlerQrl('capturer capture'),
    });
    const target = createMockElement(capturer, { 'q-e:click': stopLogHandlerQrl('target bubble') });

    (globalThis as any).__qwikLoaderStopLogs = logs;
    try {
      getSingleListener(doc, 'click').handler(createMockEvent(target));
      await vi.waitFor(() => {
        expect(logs).toEqual(['capturer capture', 'target bubble']);
      });
    } finally {
      (globalThis as any).__qwikLoaderStopLogs = previousLogs;
    }
  });

  test('applies parent preventdefault synchronously before async child bubbling completes', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    let resolveChild!: () => void;
    const anchor = createMockElement(
      null,
      {
        'preventdefault:click': true,
      },
      () => logs.push('parent'),
      'e:click'
    );
    const button = createMockElement(
      anchor,
      {},
      async () => {
        logs.push('child');
        await new Promise<void>((resolve) => {
          resolveChild = resolve;
        });
      },
      'e:click'
    );

    const event = createMockEvent(button);
    const result = getSingleListener(doc, 'click').handler(event);

    expect(event.defaultPrevented).toBe(true);
    expect(logs).toEqual(['child', 'parent']);

    resolveChild();
    await result;
  });

  test('runs ancestor sync qrls synchronously even after a child async handler', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    let resolveChild!: () => void;
    (doc as any).qFuncs_sync = [
      () => {
        logs.push('parent sync');
      },
    ];
    const container = createMockElement(null, {
      'q:container': '',
      'q:base': './',
      'q:instance': 'sync',
    });
    const anchor = createMockElement(container, {
      'q-e:click': '#0#',
    });
    const button = createMockElement(
      anchor,
      {},
      async () => {
        logs.push('child async');
        await new Promise<void>((resolve) => {
          resolveChild = resolve;
        });
      },
      'e:click'
    );

    const result = getSingleListener(doc, 'click').handler(createMockEvent(button));

    expect(logs).toEqual(['child async', 'parent sync']);

    resolveChild();
    await result;
  });

  test('waits for streamed container data before running qrl attributes', async () => {
    const { doc, win } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const container = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'sync',
    });
    const button = createMockElement(container, {
      'q-e:click': '#0#',
    });

    getSingleListener(doc, 'click').handler(createMockEvent(button));

    expect(logs).toEqual([]);
    expect(doc.dispatchEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'qerror' }));

    doc.qFuncs_sync = [
      () => {
        logs.push('clicked');
      },
    ];
    win._qwikEv.push(QwikEvContainerReady, 'sync');
    await flushQueuedTasks();

    expect(logs).toEqual(['clicked']);
  });

  test('waits for streamed container data before running chunked qrl attributes', async () => {
    const { doc, win } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderChunkLogs;
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(
      'export const handler = () => globalThis.__qwikLoaderChunkLogs.push("clicked");'
    )}`;
    const container = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'chunked',
    });
    const button = createMockElement(container, {
      'q-e:click': `${moduleUrl}#handler#`,
    });

    (globalThis as any).__qwikLoaderChunkLogs = logs;
    try {
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await flushQueuedTasks();

      expect(logs).toEqual([]);

      win._qwikEv.push(QwikEvContainerReady, 'chunked');
      await vi.waitFor(() => {
        expect(logs).toEqual(['clicked']);
      });
    } finally {
      (globalThis as any).__qwikLoaderChunkLogs = previousLogs;
    }
  });

  test('imports the chunk while still waiting for streamed container data', async () => {
    const { doc, win } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderChunkLogs;
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(
      'globalThis.__qwikLoaderChunkLogs.push("imported");' +
        'export const handler = () => globalThis.__qwikLoaderChunkLogs.push("clicked");'
    )}`;
    const container = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'early-import',
    });
    const button = createMockElement(container, {
      'q-e:click': `${moduleUrl}#handler#`,
    });

    (globalThis as any).__qwikLoaderChunkLogs = logs;
    try {
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await vi.waitFor(() => {
        expect(logs).toEqual(['imported']);
      });

      win._qwikEv.push(QwikEvContainerReady, 'early-import');
      await vi.waitFor(() => {
        expect(logs).toEqual(['imported', 'clicked']);
      });
    } finally {
      (globalThis as any).__qwikLoaderChunkLogs = previousLogs;
    }
  });

  test('imports the other chunks of a handler at once and runs the handler from its own', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderChunkLogs;
    const chunk = (source: string) =>
      `data:text/javascript;charset=utf-8%2C${encodeURIComponent(source)}`;
    const runner = chunk(
      'export const handler = () => globalThis.__qwikLoaderChunkLogs.push("ran from the first");'
    );
    const dependency = chunk('globalThis.__qwikLoaderChunkLogs.push("imported the second");');
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const button = createMockElement(container, {
      'q-e:click': `${runner}#handler##${dependency}`,
    });

    (globalThis as any).__qwikLoaderChunkLogs = logs;
    try {
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await vi.waitFor(() => {
        expect(logs).toEqual(['imported the second', 'ran from the first']);
      });
    } finally {
      (globalThis as any).__qwikLoaderChunkLogs = previousLogs;
    }
  });

  test('runs the handler when one of its other chunks fails to import', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderChunkLogs;
    const runner = `data:text/javascript;charset=utf-8%2C${encodeURIComponent(
      'export const handler = () => globalThis.__qwikLoaderChunkLogs.push("ran");//beside a failure'
    )}`;
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const button = createMockElement(container, {
      'q-e:click': `${runner}#handler##data:text/javascript%2Cthrow new Error("boom")`,
    });

    (globalThis as any).__qwikLoaderChunkLogs = logs;
    try {
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await vi.waitFor(() => {
        expect(logs).toEqual(['ran']);
      });
      await flushQueuedTasks();

      expect(doc.dispatchEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'qerror' })
      );
    } finally {
      (globalThis as any).__qwikLoaderChunkLogs = previousLogs;
    }
  });

  describe('what it tells the preloader', () => {
    test.each([
      ['queues the chunks it imports for a preloader that has not loaded yet', false],
      ['tells a loaded preloader which chunks it imports', true],
    ])('%s', async (_title, isPreloaderLoaded) => {
      const { doc, win } = createLoaderEnvironment(['e:click']);
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const button = createMockElement(container, {
        'q-e:click': 'core.js#handler##handler.js,other.js',
      });
      win.qPreload = isPreloaderLoaded ? vi.fn() : undefined;
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        getSingleListener(doc, 'click').handler(createMockEvent(button));

        const hint = [['core.js', 'handler.js', 'other.js'], 1];
        if (isPreloaderLoaded) {
          expect(win.qPreload).toHaveBeenCalledWith(...hint);
        } else {
          expect(win.qPreloadQueue).toEqual([hint]);
        }
        await vi.waitFor(() => {
          expect(consoleError).toHaveBeenCalled();
        });
      } finally {
        consoleError.mockRestore();
      }
    });

    test('leaves the preloader alone when a page lifecycle event imports a chunk', async () => {
      const { doc, win } = createLoaderEnvironment(['d:qinit']);
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const element = createMockElement(container, { 'q-d:qinit': 'init.js#handler#' });
      doc.querySelectorAll.mockReturnValue([element]);
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        doc.readyState = 'complete';
        getSingleListener(doc, 'readystatechange').handler(
          createMockEvent(doc, 'readystatechange')
        );
        await vi.waitFor(() => {
          expect(consoleError).toHaveBeenCalled();
        });

        expect(win.qPreloadQueue).toBeUndefined();
      } finally {
        consoleError.mockRestore();
      }
    });

    test('a user event starts a preloader that has not loaded: a click on a button whose handler is in handler.js calls qPreloadStart', async () => {
      const { doc, win } = createLoaderEnvironment(['e:click']);
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const button = createMockElement(container, { 'q-e:click': 'handler.js#handler#' });
      win.qPreloadStart = vi.fn();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        getSingleListener(doc, 'click').handler(createMockEvent(button));

        expect(win.qPreloadStart).toHaveBeenCalledOnce();
        await vi.waitFor(() => {
          expect(consoleError).toHaveBeenCalled();
        });
      } finally {
        consoleError.mockRestore();
      }
    });

    test("a loaded preloader is not started again: with qPreload defined, a click doesn't call qPreloadStart", async () => {
      const { doc, win } = createLoaderEnvironment(['e:click']);
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const button = createMockElement(container, { 'q-e:click': 'handler.js#handler#' });
      win.qPreload = vi.fn();
      win.qPreloadStart = vi.fn();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        getSingleListener(doc, 'click').handler(createMockEvent(button));

        expect(win.qPreloadStart).not.toHaveBeenCalled();
        await vi.waitFor(() => {
          expect(consoleError).toHaveBeenCalled();
        });
      } finally {
        consoleError.mockRestore();
      }
    });

    test("a page lifecycle event doesn't start the preloader: qinit on an element with q-d:qinit doesn't call qPreloadStart", async () => {
      const { doc, win } = createLoaderEnvironment(['d:qinit']);
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const element = createMockElement(container, { 'q-d:qinit': 'init.js#handler#' });
      doc.querySelectorAll.mockReturnValue([element]);
      win.qPreloadStart = vi.fn();
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        doc.readyState = 'complete';
        getSingleListener(doc, 'readystatechange').handler(
          createMockEvent(doc, 'readystatechange')
        );
        await vi.waitFor(() => {
          expect(consoleError).toHaveBeenCalled();
        });

        expect(win.qPreloadStart).not.toHaveBeenCalled();
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  test('runs an already imported handler at once when only its other chunks differ', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderChunkLogs;
    const chunk = (source: string) =>
      `data:text/javascript;charset=utf-8%2C${encodeURIComponent(source)}`;
    const runner = chunk(
      'export const handler = () => globalThis.__qwikLoaderChunkLogs.push("ran");//cached'
    );
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const firstButton = createMockElement(container, {
      'q-e:click': `${runner}#handler##${chunk('//first')}`,
    });
    const secondButton = createMockElement(container, {
      'q-e:click': `${runner}#handler##${chunk('//second')}`,
    });

    (globalThis as any).__qwikLoaderChunkLogs = logs;
    try {
      const click = getSingleListener(doc, 'click').handler;
      click(createMockEvent(firstButton));
      await vi.waitFor(() => {
        expect(logs).toEqual(['ran']);
      });

      click(createMockEvent(secondButton));
      expect(logs).toEqual(['ran', 'ran']);
    } finally {
      (globalThis as any).__qwikLoaderChunkLogs = previousLogs;
    }
  });

  test('reports a failed chunk import once when the container was streamed', async () => {
    const { doc, win } = createLoaderEnvironment(['e:click']);
    const container = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'missing',
    });
    const button = createMockElement(container, {
      'q-e:click': 'data:text/javascript,throw new Error("boom")#handler#',
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      win._qwikEv.push(QwikEvContainerReady, 'missing');

      await vi.waitFor(() => {
        expect(consoleError).toHaveBeenCalled();
      });
      await flushQueuedTasks();

      const importErrors = doc.dispatchEvent.mock.calls
        .map(([ev]: any[]) => ev)
        .filter((ev: any) => ev.type === 'qerror');
      expect(importErrors).toHaveLength(1);
      expect(importErrors[0].detail.importError).toBe('async');
      expect(consoleError).toHaveBeenCalledTimes(1);
    } finally {
      consoleError.mockRestore();
    }
  });

  describe('a qerror listener that fails', () => {
    const failingChunk = (message: string) =>
      `data:text/javascript,throw new Error("${message}")#handler#`;
    const waitForLaterRounds = () => new Promise((resolve) => setTimeout(resolve, 20));

    const removeListenersAfter = (qErrorLimit: number, doc: any) => {
      const dispatchEvent = doc.dispatchEvent.getMockImplementation()!;
      let qErrorCount = 0;
      doc.dispatchEvent.mockImplementation((ev: any) => {
        if (ev.type === 'qerror' && ++qErrorCount > qErrorLimit) {
          doc.querySelectorAll.mockReturnValue([]);
        }
        return dispatchEvent(ev);
      });
    };

    const clickWithQErrorListener = async (listenerQrl: string, expectedErrorLogs: number) => {
      const { doc } = createLoaderEnvironment(['d:qerror', 'e:click']);
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const listenerElement = createMockElement(container, { 'q-d:qerror': listenerQrl });
      doc.querySelectorAll.mockReturnValue([listenerElement]);
      removeListenersAfter(3, doc);
      const button = createMockElement(container, { 'q-e:click': failingChunk('click chunk') });
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        getSingleListener(doc, 'click').handler(createMockEvent(button));
        await vi.waitFor(() => {
          expect(consoleError.mock.calls.length).toBeGreaterThanOrEqual(expectedErrorLogs);
        });
        await waitForLaterRounds();

        return {
          qErrors: doc.dispatchEvent.mock.calls
            .map(([ev]: any[]) => ev)
            .filter((ev: any) => ev.type === 'qerror'),
          loggedMessages: consoleError.mock.calls.map(([error]: any[]) => error.message),
        };
      } finally {
        doc.querySelectorAll.mockReturnValue([]);
        consoleError.mockRestore();
      }
    };

    test("doesn't fire qerror again when its own chunk fails to load", async () => {
      const { qErrors, loggedMessages } = await clickWithQErrorListener(
        failingChunk('listener chunk'),
        2
      );

      expect(qErrors).toHaveLength(1);
      expect(qErrors[0].detail.error.message).toBe('click chunk');
      expect(loggedMessages).toEqual(['click chunk', 'listener chunk']);
    });

    test("doesn't fire qerror again when it throws", async () => {
      const throwingListener =
        'data:text/javascript,export const handler = () => { throw new Error("listener threw") }#handler#';
      const { qErrors, loggedMessages } = await clickWithQErrorListener(throwingListener, 2);

      expect(qErrors).toHaveLength(1);
      expect(qErrors[0].detail.error.message).toBe('click chunk');
      expect(loggedMessages).toEqual(['click chunk', 'listener threw']);
    });
  });

  test('falls back to readystatechange while waiting for streamed container data', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const container = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'sync',
    });
    const button = createMockElement(container, {
      'q-e:click': '#0#',
    });

    getSingleListener(doc, 'click').handler(createMockEvent(button));

    expect(logs).toEqual([]);

    doc.qFuncs_sync = [
      () => {
        logs.push('clicked');
      },
    ];
    doc.readyState = 'interactive';
    const listeners = getListeners(doc, 'readystatechange');
    for (let i = 0; i < listeners.length; i++) {
      listeners[i]!.handler(createMockEvent(doc, 'readystatechange'));
    }
    await flushQueuedTasks();

    expect(logs).toEqual(['clicked']);
  });

  describe('a sync handler held while the page loads', () => {
    const clickHeldSyncHandler = () => {
      const env = createLoaderEnvironment(['e:click']);
      const container = createMockElement(null, {
        'q:container': 'paused',
        'q:base': './',
        'q:instance': 'held',
      });
      const link = createMockElement(container, { 'q-e:click': '#0#' });
      getSingleListener(env.doc, 'click').handler(createMockEvent(link));
      return env;
    };
    const getQErrors = (doc: any) =>
      doc.dispatchEvent.mock.calls
        .map(([ev]: any[]) => ev)
        .filter((ev: any) => ev.type === 'qerror');

    test('is dropped quietly when the load stops before its container is ready: a navigation that cuts off the page fires no qerror', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const { doc } = clickHeldSyncHandler();

        // The browser aborts the parser, so qFuncs and the ready command never arrive
        doc.readyState = 'complete';
        const listeners = getListeners(doc, 'readystatechange');
        for (let i = 0; i < listeners.length; i++) {
          listeners[i]!.handler(createMockEvent(doc, 'readystatechange'));
        }
        await flushQueuedTasks();

        expect(getQErrors(doc)).toEqual([]);
        expect(consoleError).not.toHaveBeenCalled();
      } finally {
        consoleError.mockRestore();
      }
    });

    test('is reported when missing once its container is ready: #0 without qFuncs fires qerror sync with sym:0', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const { doc, win } = clickHeldSyncHandler();

        win._qwikEv.push(QwikEvContainerReady, 'held');
        await flushQueuedTasks();

        const qErrors = getQErrors(doc);
        expect(qErrors).toHaveLength(1);
        expect(qErrors[0].detail.importError).toBe('sync');
        expect(qErrors[0].detail.error.message).toBe('sym:0');
        expect(consoleError).toHaveBeenCalledOnce();
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  test('waits only for the streamed container that owns the qready command', async () => {
    const { doc, win } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const firstContainer = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'first',
    });
    const secondContainer = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'second',
    });
    const firstButton = createMockElement(firstContainer, {
      'q-e:click': '#0#',
    });
    const secondButton = createMockElement(secondContainer, {
      'q-e:click': '#0#',
    });

    getSingleListener(doc, 'click').handler(createMockEvent(firstButton));
    getSingleListener(doc, 'click').handler(createMockEvent(secondButton));

    expect(logs).toEqual([]);
    expect(doc.dispatchEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'qerror' }));

    doc.qFuncs_first = [
      () => {
        logs.push('first');
      },
    ];
    doc.qFuncs_second = [
      () => {
        logs.push('second');
      },
    ];

    win._qwikEv.push(QwikEvContainerReady, 'first');
    await flushQueuedTasks();

    expect(logs).toEqual(['first']);
    expect(doc.dispatchEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'qerror' }));

    win._qwikEv.push(QwikEvContainerReady, 'second');
    await flushQueuedTasks();

    expect(logs).toEqual(['first', 'second']);
  });
  test('runs a deferred click handler while a document qcinit handler is still pending', async () => {
    const { doc } = createLoaderEnvironment(['d:qcinit', 'e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderStopLogs;
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const routerInit = createMockElement(
      container,
      {},
      () => new Promise<void>(() => {}),
      'd:qcinit'
    );
    doc.querySelectorAll.mockReturnValue([routerInit]);
    const button = createMockElement(container, { 'q-e:click': stopLogHandlerQrl('click') });

    (globalThis as any).__qwikLoaderStopLogs = logs;
    try {
      doc.dispatchEvent(createMockEvent(doc, 'qcinit', { bubbles: false }));
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await vi.waitFor(() => {
        expect(logs).toEqual(['click']);
      });
    } finally {
      (globalThis as any).__qwikLoaderStopLogs = previousLogs;
    }
  });

  test('runs a deferred click handler while a qvisible handler is still pending', async () => {
    const { doc, win } = createLoaderEnvironment(['e:qvisible', 'e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderStopLogs;
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const visible = createMockElement(
      container,
      {},
      () => new Promise<void>(() => {}),
      'e:qvisible'
    );
    const button = createMockElement(container, { 'q-e:click': stopLogHandlerQrl('click') });
    doc.readyState = 'complete';
    getSingleListener(doc, 'readystatechange').handler(createMockEvent(doc, 'readystatechange'));

    (globalThis as any).__qwikLoaderStopLogs = logs;
    try {
      win.__qwikLoaderIntersect([{ isIntersecting: true, target: visible }]);
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await vi.waitFor(() => {
        expect(logs).toEqual(['click']);
      });
    } finally {
      (globalThis as any).__qwikLoaderStopLogs = previousLogs;
    }
  });

  test('preserves event order when chunks load out of order', async () => {
    const logs: string[] = [];
    let loadLeave!: () => void;
    const leave = new Promise<void>((resolve) => (loadLeave = resolve));
    let finishLeave!: () => void;
    const pending = new Promise<void>((resolve) => (finishLeave = resolve));
    const load = vi.fn(async (href: string) => {
      if (href.endsWith('leave.js')) {
        await leave;
        return {
          run: async () => {
            logs.push('leave');
            await pending;
            logs.push('finished');
          },
        };
      }
      return { run: () => logs.push('over') };
    });
    const { doc } = createLoaderEnvironment(['e:mouseleave', 'e:mouseover'], load);
    const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
    const red = createMockElement(container, { 'q-e:mouseleave': 'leave.js#run#' });
    const blue = createMockElement(container, { 'q-e:mouseover': 'over.js#run#' });

    getSingleListener(doc, 'mouseleave').handler(createMockEvent(red, 'mouseleave'));
    getSingleListener(doc, 'mouseover').handler(createMockEvent(blue, 'mouseover'));
    await flushQueuedTasks();
    expect(load).toHaveBeenCalledTimes(2);
    expect(logs).toEqual([]);

    loadLeave();
    await vi.waitFor(() => expect(logs).toEqual(['leave', 'over']));
    finishLeave();
    await vi.waitFor(() => expect(logs).toEqual(['leave', 'over', 'finished']));
  });

  test('a second click on the same button can finish before the first click', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => (finish = resolve));
    const completed: number[] = [];
    const button = createMockElement(null, {});
    button._qDispatch = {
      'e:click': [
        async (event: MouseEvent) => {
          if (event.detail === 1) {
            await pending;
          }
        },
        (event: MouseEvent) => completed.push(event.detail),
      ],
    };
    const click = getSingleListener(doc, 'click').handler;

    click(createMockEvent(button, 'click', { detail: 1 }));
    click(createMockEvent(button, 'click', { detail: 2 }));
    await flushQueuedTasks();
    expect(completed).toEqual([2]);

    finish();
    await flushQueuedTasks();
    expect(completed).toEqual([2, 1]);
  });

  test('sync$ can prevent default while another click handler is pending', () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const container = createMockElement(null, {
      'q:container': 'resumed',
      'q:base': './',
      'q:instance': 'sync',
    });
    const slowHandler = vi.fn(() => new Promise<void>(() => {}));
    const slow = createMockElement(container, {}, slowHandler);
    const link = createMockElement(container, { 'q-e:click': '#0#' });
    doc.qFuncs_sync = [(event: Event) => event.preventDefault()];
    const click = getSingleListener(doc, 'click').handler;
    const event = createMockEvent(link);

    click(createMockEvent(slow));
    expect(slowHandler).toHaveBeenCalledOnce();
    click(event);
    expect(event.defaultPrevented).toBe(true);
  });

  test.each(['client', 'imported', 'inline'])(
    'within a single click, the second handler waits for the first to finish (%s handlers)',
    async (source) => {
      let finish!: () => void;
      const pending = new Promise<void>((resolve) => (finish = resolve));
      const start = vi.fn(() => pending);
      const next = vi.fn();
      const other = vi.fn();
      const { doc } = createLoaderEnvironment(['e:click'], async () => ({ start, next, other }));
      const container = createMockElement(null, {
        'q:container': 'resumed',
        'q:base': './',
        'q:instance': 'test',
      });
      const first = createMockElement(container, {
        'q-e:click': source === 'inline' ? '#0#|#1#' : 'click.js#start#|click.js#next#',
      });
      if (source === 'client') {
        first._qDispatch = { 'e:click': [start, next] };
      }
      doc.qFuncs_test = [start, next];
      const second = createMockElement(container, { 'q-e:click': 'other.js#other#' });
      const click = getSingleListener(doc, 'click').handler;

      click(createMockEvent(first));
      click(createMockEvent(second));
      await vi.waitFor(() => expect(other).toHaveBeenCalledOnce());
      expect(start).toHaveBeenCalledOnce();
      expect(next).not.toHaveBeenCalled();
      finish();
      await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
    }
  );

  describe('document and window handlers', () => {
    const setup = (events: string[]) => {
      const { doc, win } = createLoaderEnvironment(events);
      const logs: string[] = [];
      const documentListener = createMockElement(null, {}, () => logs.push('document'), 'd:click');
      const windowListener = createMockElement(null, {}, () => logs.push('window'), 'w:click');
      doc.querySelectorAll.mockImplementation((selector: string) =>
        selector === '[q-d\\:click]'
          ? [documentListener]
          : selector === '[q-w\\:click]'
            ? [windowListener]
            : []
      );
      return { doc, win, logs };
    };

    test('run after element handlers, whatever order they were registered in: a click on a button runs its onClick$, then document:onClick$, then window:onClick$', () => {
      const { doc, win, logs } = setup(['w:click', 'd:click', 'e:click']);
      const button = createMockElement(null, {}, () => logs.push('button'));

      dispatchFromElement(doc, win, createMockEvent(button));

      expect(logs).toEqual(['button', 'document', 'window']);
    });

    test('see the default an element handler prevented: a sync$ preventDefault on a link is visible to document:onClick$', () => {
      const { doc, win } = setup(['d:click', 'e:click']);
      let seen: boolean | undefined;
      const link = createMockElement(null, {}, (ev) => ev.preventDefault());
      const documentListener = createMockElement(
        null,
        {},
        (ev) => (seen = ev.defaultPrevented),
        'd:click'
      );
      doc.querySelectorAll.mockReturnValue([documentListener]);

      dispatchFromElement(doc, win, createMockEvent(link));

      expect(seen).toBe(true);
    });

    test.each([
      ['stoppropagation:click', { 'stoppropagation:click': true }, undefined],
      ['stopPropagation()', {}, (ev: any) => ev.stopPropagation()],
    ])(
      "don't run when an element stops propagation: a click on a button with %s skips document:onClick$ and window:onClick$",
      (_, attrs, stop) => {
        const { doc, win, logs } = setup(['d:click', 'w:click', 'e:click']);
        const button = createMockElement(null, attrs, (ev) => {
          logs.push('button');
          stop?.(ev);
        });

        dispatchFromElement(doc, win, createMockEvent(button));

        expect(logs).toEqual(['button']);
      }
    );

    test("don't reach elements that an element handler rendered for the same event: a click that opens a popover doesn't reach the popover's document:onClick$", () => {
      const { doc, win, logs } = setup(['e:click', 'd:click']);
      const popover = createMockElement(null, {}, () => logs.push('popover'), 'd:click');
      const button = createMockElement(null, {}, () => {
        logs.push('button');
        doc.querySelectorAll.mockReturnValue([popover]);
      });

      dispatchFromElement(doc, win, createMockEvent(button));

      expect(logs).toEqual(['button', 'document']);
    });

    test("skip an event that was already under way when they were registered: a click whose capture phase ran before d:click was registered doesn't reach document:onClick$", () => {
      const { doc, logs } = setup(['d:click']);
      const bubble = getListeners(doc, 'click').find((listener) => !listener.options.capture)!;

      expect(() => bubble.handler(createMockEvent(createMockElement(null, {})))).not.toThrow();
      expect(logs).toEqual([]);
    });

    test('run first with capture: a document:onClick$ on an element with capture:click runs before the button and despite stoppropagation:click', () => {
      const { doc, win } = createLoaderEnvironment(['e:click', 'd:click']);
      const logs: string[] = [];
      const capturing = createMockElement(
        null,
        { 'capture:click': true },
        () => logs.push('document capture'),
        'd:click'
      );
      doc.querySelectorAll.mockReturnValue([capturing]);
      const button = createMockElement(null, { 'stoppropagation:click': true }, () =>
        logs.push('button')
      );

      dispatchFromElement(doc, win, createMockEvent(button));

      expect(logs).toEqual(['document capture', 'button']);
    });

    test('run once when their capture: attribute changes during the event: a document:onClick$ that drops capture:click runs once', () => {
      const { doc, win } = createLoaderEnvironment(['e:click', 'd:click']);
      let runs = 0;
      const toggling = createMockElement(
        null,
        { 'capture:click': true },
        () => {
          runs++;
          toggling.removeAttribute('capture:click');
        },
        'd:click'
      );
      doc.querySelectorAll.mockReturnValue([toggling]);

      dispatchFromElement(doc, win, createMockEvent(createMockElement(null, {})));

      expect(runs).toBe(1);
    });

    test('a capture: document handler that stops propagation keeps element handlers from running: a click on a button skips its onClick$', () => {
      const { doc, win } = createLoaderEnvironment(['e:click', 'd:click']);
      const logs: string[] = [];
      const capturing = createMockElement(
        null,
        { 'capture:click': true, 'stoppropagation:click': true },
        () => logs.push('document capture'),
        'd:click'
      );
      doc.querySelectorAll.mockReturnValue([capturing]);
      const button = createMockElement(null, {}, () => logs.push('button'));

      dispatchFromElement(doc, win, createMockEvent(button));

      expect(logs).toEqual(['document capture']);
    });

    test('leave element handlers alone when a listener outside Qwik stopped the event first: a click stopped by a native document listener still runs the button onClick$', () => {
      const { doc } = createLoaderEnvironment(['e:click']);
      const logs: string[] = [];
      const button = createMockElement(null, {}, () => logs.push('button'));

      getSingleListener(doc, 'click').handler(
        createMockEvent(button, 'click', { cancelBubble: true })
      );

      expect(logs).toEqual(['button']);
    });

    test('run passive handlers once, after element handlers, without preventing default: document:onClick$ with passive:click and preventdefault:click', () => {
      const { doc, win } = createLoaderEnvironment(['e:click', 'dp:click']);
      const logs: string[] = [];
      const passive = createMockElement(
        null,
        { 'preventdefault:click': true },
        () => logs.push('passive document'),
        'dp:click'
      );
      doc.querySelectorAll.mockReturnValue([passive]);
      const button = createMockElement(null, {}, () => logs.push('button'));
      const event = createMockEvent(button);

      dispatchFromElement(doc, win, event);

      expect(logs).toEqual(['button', 'passive document']);
      expect(event.defaultPrevented).toBe(false);
    });

    test("still run for events that don't bubble: focus on an input runs document:onFocus$ and window:onFocus$", () => {
      const { doc, win } = createLoaderEnvironment(['d:focus', 'w:focus']);
      const logs: string[] = [];
      const documentListener = createMockElement(null, {}, () => logs.push('document'), 'd:focus');
      const windowListener = createMockElement(null, {}, () => logs.push('window'), 'w:focus');
      doc.querySelectorAll.mockImplementation((selector: string) =>
        selector === '[q-d\\:focus]' ? [documentListener] : [windowListener]
      );
      const input = createMockElement(null, {});

      dispatchFromElement(doc, win, createMockEvent(input, 'focus', { bubbles: false }));

      expect(logs).toEqual(['window', 'document']);
    });
  });
});
