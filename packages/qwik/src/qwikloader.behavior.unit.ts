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

function bootLoader(document: any, window: any) {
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

    constructor(_cb: Function) {}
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
  )(
    window,
    document,
    CustomEventImpl,
    IntersectionObserverImpl,
    CSSImpl,
    { now: () => 1 },
    (href: string) => import(/* @vite-ignore */ href.replace('%2C', ','))
  );
}

function createLoaderEnvironment(initialEvents: QwikEventItem[]) {
  const doc = createEventTarget() as any;
  doc.readyState = 'loading';
  doc.baseURI = 'http://qwik.dev/';
  doc.body = { lastElementChild: null };
  doc.documentElement = {};

  const win = createEventTarget() as any;
  win._qwikEv = [...initialEvents];
  win.requestIdleCallback = undefined;
  win.setTimeout = vi.fn();

  bootLoader(doc, win);

  return { doc, win };
}

function getSingleListener(target: ReturnType<typeof createEventTarget>, eventName: string) {
  const registrations = target.listeners.get(eventName);
  expect(registrations).toBeDefined();
  expect(registrations).toHaveLength(1);
  return registrations![0]!;
}

test.each(['throw', 'missing'])(
  'does not emit qerror recursively when its handler is %s',
  (mode) => {
    const { doc } = createLoaderEnvironment(['d:qerror']);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = createMockElement(null, {
      'q:container': '',
      'q:base': './',
      'q:instance': 'error',
    });
    const carrier = createMockElement(container, { 'q-d:qerror': '#0#' });
    doc.qFuncs_error =
      mode === 'missing'
        ? []
        : [
            () => {
              throw new Error('report failed');
            },
          ];
    doc.querySelectorAll.mockReturnValue([carrier]);
    doc.dispatchEvent.mockImplementation(() => true);
    getSingleListener(doc, 'qerror').handler({ type: 'qerror' });
    expect(doc.dispatchEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'qerror' }));
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  }
);

test.each<{ owner: string; attrs: Record<string, string>; rethrows: boolean }>([
  { owner: 'no Catch', attrs: {}, rethrows: true },
  { owner: 'a Catch', attrs: { 'q:catch': '1' }, rethrows: false },
])('a handler error on an element owned by $owner rethrows: $rethrows', ({ attrs, rethrows }) => {
  const { doc, win } = createLoaderEnvironment(['e:click']);
  const error = new Error('handler failed');
  const container = createMockElement(null, {
    'q:container': '',
    'q:base': './',
    'q:instance': 'error',
  });
  const button = createMockElement(container, { 'q-e:click': '#0#', ...attrs });
  doc.qFuncs_error = [
    () => {
      throw error;
    },
  ];

  getSingleListener(doc, 'click').handler(createMockEvent(button));

  expect(doc.dispatchEvent).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'qerror', detail: expect.objectContaining({ error }) })
  );
  expect(win.setTimeout).toHaveBeenCalledTimes(rethrows ? 1 : 0);
  if (rethrows) {
    expect(win.setTimeout.mock.calls[0][0]).toThrow(error);
  }
});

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

async function flushQueuedTasks() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

describe('qwikloader behavior', () => {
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
    expect(getSingleListener(doc, 'scroll').options).toEqual({
      capture: true,
      passive: false,
    });
    expect(getSingleListener(win, 'resize').options).toEqual({
      capture: true,
      passive: true,
    });
    expect(getSingleListener(doc, 'readystatechange').options).toEqual({
      capture: false,
      passive: false,
    });

    win._qwikEv.push('w:keyup');

    expect(getSingleListener(win, 'keyup').options).toEqual({
      capture: true,
      passive: false,
    });

    win._qwikEv.push('dp:scroll');

    expect(getListeners(doc, 'scroll')[1].options).toEqual({
      capture: true,
      passive: true,
    });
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

  test('dispatches captured qDispatch entries as one handler', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const handler = vi.fn();
    const button = createMockElement(null, {});
    const captured = ['row'] as any[] & {
      _qHandler: typeof handler;
      _qRun: (
        captures: any[] & { _qHandler: typeof handler },
        event: Event,
        element: Element
      ) => unknown;
    };
    captured._qHandler = handler;
    captured._qRun = (
      captures: any[] & { _qHandler: typeof handler },
      event: Event,
      element: Element
    ) => {
      expect(captures).toBe(captured);
      return captures._qHandler(event, element);
    };
    button._qDispatch = {
      'e:click': captured,
    };
    const event = createMockEvent(button);

    await getSingleListener(doc, 'click').handler(event);

    expect(handler).toHaveBeenCalledWith(event, button);
  });

  test('dispatches qDispatch handler arrays as multiple handlers', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    const button = createMockElement(null, {});
    button._qDispatch = {
      'e:click': [() => logs.push('first'), () => logs.push('second')],
    };

    await getSingleListener(doc, 'click').handler(createMockEvent(button));

    expect(logs).toEqual(['first', 'second']);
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

  test('dispatches later events while an earlier handler is still pending', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    let calls = 0;
    let resolveFirst!: () => void;
    const button = createMockElement(null, {}, async () => {
      const call = ++calls;
      logs.push(`start ${call}`);
      if (call === 1) {
        await new Promise<void>((resolve) => {
          resolveFirst = resolve;
        });
      }
      logs.push(`end ${call}`);
    });
    const listener = getSingleListener(doc, 'click').handler;

    listener(createMockEvent(button));
    listener(createMockEvent(button));

    // native listeners start every event in its own dispatch; nothing waits on a pending promise
    expect(logs).toEqual(['start 1', 'start 2', 'end 2']);

    resolveFirst();
    await flushQueuedTasks();

    expect(logs).toEqual(['start 1', 'start 2', 'end 2', 'end 1']);
  });

  test('dispatches a lazy click while a qinit handler is still pending', async () => {
    const { doc } = createLoaderEnvironment(['d:qinit', 'e:click']);
    const logs: string[] = [];
    const previousLogs = (globalThis as any).__qwikLoaderChunkLogs;
    (globalThis as any).__qwikLoaderChunkLogs = logs;
    let releaseInit!: () => void;
    const init = createMockElement(
      null,
      { 'q-d:qinit': '' },
      async () => {
        logs.push('init:start');
        await new Promise<void>((resolve) => {
          releaseInit = resolve;
        });
        logs.push('init:done');
      },
      'd:qinit'
    );
    doc.querySelectorAll.mockImplementation((selector: string) =>
      selector === '[q-d\\:qinit]' ? [init] : []
    );
    doc.readyState = 'interactive';
    getSingleListener(doc, 'readystatechange').handler(createMockEvent(doc, 'readystatechange'));
    expect(logs).toEqual(['init:start']);

    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(
      'export const handler = () => globalThis.__qwikLoaderChunkLogs.push("clicked");'
    )}`;
    const container = createMockElement(null, {
      'q:container': 'paused',
      'q:base': './',
      'q:instance': 'lifecycle',
    });
    const button = createMockElement(container, { 'q-e:click': `${moduleUrl}#handler#` });

    try {
      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await vi.waitFor(() => expect(logs).toEqual(['init:start', 'clicked']));
      releaseInit();
      await vi.waitFor(() => expect(logs).toEqual(['init:start', 'clicked', 'init:done']));
    } finally {
      releaseInit();
      await flushQueuedTasks();
      (globalThis as any).__qwikLoaderChunkLogs = previousLogs;
    }
  });

  describe('handlers that load before they start', () => {
    type Phases = Record<string, { loaded: Promise<void>; body?: Promise<void> }>;

    /** One cached internal symbol for every element, like the `_run` the server emits. */
    const loadingQrl = (label: string) =>
      `data:text/javascript;charset=utf-8,${encodeURIComponent(
        'export function _load() { return globalThis.__qwikLoaderLoad(this); }'
      )}#_load#${label}`;

    const setup = async (phases: Phases) => {
      const { doc } = createLoaderEnvironment(['e:click']);
      const logs: string[] = [];
      (globalThis as any).__qwikLoaderLoad = (label: string) => {
        logs.push(`load ${label}`);
        return phases[label].loaded.then(() => () => {
          logs.push(`start ${label}`);
          return phases[label].body;
        });
      };
      const container = createMockElement(null, { 'q:container': 'resumed', 'q:base': './' });
      const click = getSingleListener(doc, 'click').handler;
      const button = (label: string) =>
        createMockElement(container, { 'q-e:click': loadingQrl(label) });
      // the first event imports the symbol; later ones find it cached
      click(createMockEvent(button('warm')));
      await vi.waitFor(() => expect(logs).toEqual(['load warm', 'start warm']));
      logs.length = 0;
      return { click, button, container, logs };
    };

    test('starts them in event order when an earlier one loads slower', async () => {
      let finishLoading!: () => void;
      const { click, button, logs } = await setup({
        warm: { loaded: Promise.resolve() },
        first: { loaded: new Promise<void>((resolve) => (finishLoading = resolve)) },
        second: { loaded: Promise.resolve() },
      });

      click(createMockEvent(button('first')));
      click(createMockEvent(button('second')));
      await flushQueuedTasks();
      // both load at once, but neither may start yet
      expect(logs).toEqual(['load first', 'load second']);

      finishLoading();
      await vi.waitFor(() =>
        expect(logs).toEqual(['load first', 'load second', 'start first', 'start second'])
      );
    });

    test('starts a later one while an earlier one is still running', async () => {
      const { click, button, logs } = await setup({
        warm: { loaded: Promise.resolve() },
        first: { loaded: Promise.resolve(), body: new Promise<void>(() => {}) },
        second: { loaded: Promise.resolve() },
      });

      click(createMockEvent(button('first')));
      click(createMockEvent(button('second')));

      await vi.waitFor(() =>
        expect(logs).toEqual(['load first', 'load second', 'start first', 'start second'])
      );
    });

    test('holds a client handler back until an earlier event has loaded', async () => {
      let finishLoading!: () => void;
      const { click, button, container, logs } = await setup({
        warm: { loaded: Promise.resolve() },
        first: { loaded: new Promise<void>((resolve) => (finishLoading = resolve)) },
      });
      // a client-rendered lazy handler returns its start
      const clientButton = createMockElement(container, {}, () => () => {
        logs.push('start client');
      });

      click(createMockEvent(button('first')));
      click(createMockEvent(clientButton));
      await flushQueuedTasks();
      expect(logs).toEqual(['load first']);

      finishLoading();
      await vi.waitFor(() => expect(logs).toEqual(['load first', 'start first', 'start client']));
    });

    test('starts a parent handler only after a still-loading child handler has started', async () => {
      let finishLoading!: () => void;
      const { click, container, logs } = await setup({
        warm: { loaded: Promise.resolve() },
        child: { loaded: new Promise<void>((resolve) => (finishLoading = resolve)) },
      });
      const parent = createMockElement(container, {}, () => () => {
        logs.push('start parent');
      });
      const child = createMockElement(parent, { 'q-e:click': loadingQrl('child') });

      click(createMockEvent(child));
      await flushQueuedTasks();
      expect(logs).toEqual(['load child']);

      finishLoading();
      await vi.waitFor(() => expect(logs).toEqual(['load child', 'start child', 'start parent']));
    });

    test('starts a parent handler only after a still-loading client-rendered child has started', async () => {
      const { doc } = createLoaderEnvironment(['e:click']);
      const logs: string[] = [];
      let finishLoading!: () => void;
      const loaded = new Promise<void>((resolve) => (finishLoading = resolve));
      const parent = createMockElement(null, {}, () => () => logs.push('start parent'));
      const child = createMockElement(parent, {}, () =>
        loaded.then(() => () => logs.push('start child'))
      );

      getSingleListener(doc, 'click').handler(createMockEvent(child));
      await flushQueuedTasks();
      expect(logs).toEqual([]);

      finishLoading();
      await vi.waitFor(() => expect(logs).toEqual(['start child', 'start parent']));
    });

    test('runs a client-rendered sync handler after a still-loading handler of the same element', async () => {
      const { doc } = createLoaderEnvironment(['e:click']);
      const logs: string[] = [];
      let finishLoading!: () => void;
      const loaded = new Promise<void>((resolve) => (finishLoading = resolve));
      const button = createMockElement(null, {});
      button._qDispatch = {
        'e:click': [() => loaded.then(() => () => logs.push('lazy')), () => logs.push('sync')],
      };

      getSingleListener(doc, 'click').handler(createMockEvent(button));
      await flushQueuedTasks();
      expect(logs).toEqual([]);

      finishLoading();
      await vi.waitFor(() => expect(logs).toEqual(['lazy', 'sync']));
    });

    test('runs a client-rendered sync handler during the dispatch while a child handler loads', () => {
      const { doc } = createLoaderEnvironment(['e:click']);
      // a sync$ handler runs when called; a lazy one returns a promise of its start while loading
      const link = createMockElement(null, {}, (ev) => ev.preventDefault());
      const child = createMockElement(link, {}, () => new Promise(() => {}));
      const event = createMockEvent(child);

      getSingleListener(doc, 'click').handler(event);

      expect(event.defaultPrevented).toBe(true);
    });

    test('starts later events after an earlier one fails to load', async () => {
      const failed = Promise.reject(new Error('load failed'));
      failed.catch(() => {});
      const { click, button, logs } = await setup({
        warm: { loaded: Promise.resolve() },
        first: { loaded: failed },
        second: { loaded: Promise.resolve() },
      });

      click(createMockEvent(button('first')));
      click(createMockEvent(button('second')));

      await vi.waitFor(() => expect(logs).toEqual(['load first', 'load second', 'start second']));
    });

    test('skips one whose element was removed while it loaded', async () => {
      let finishLoading!: () => void;
      const { click, button, logs } = await setup({
        warm: { loaded: Promise.resolve() },
        first: { loaded: new Promise<void>((resolve) => (finishLoading = resolve)) },
      });
      const removed = button('first');

      click(createMockEvent(removed));
      removed.isConnected = false;
      finishLoading();
      await flushQueuedTasks();

      expect(logs).toEqual(['load first']);
    });
  });

  test('runs sync qrls during dispatch while a prior event is still pending', async () => {
    const { doc } = createLoaderEnvironment(['e:click']);
    const logs: string[] = [];
    let resolvePrior!: () => void;
    (doc as any).qFuncs_sync = [
      (ev: any) => {
        logs.push('sync preventDefault');
        ev.preventDefault();
      },
    ];
    const container = createMockElement(null, {
      'q:container': '',
      'q:base': './',
      'q:instance': 'sync',
    });
    const other = createMockElement(container, {}, async () => {
      logs.push('prior async');
      await new Promise<void>((resolve) => {
        resolvePrior = resolve;
      });
      logs.push('prior done');
    });
    const link = createMockElement(container, {
      'q-e:click': '#0#',
    });
    const listener = getSingleListener(doc, 'click').handler;

    listener(createMockEvent(other));
    const linkEvent = createMockEvent(link);
    const result = listener(linkEvent);

    // the sync$ modifier must apply inside the dispatch, before the prior event settles
    expect(linkEvent.defaultPrevented).toBe(true);
    expect(logs).toEqual(['prior async', 'sync preventDefault']);

    resolvePrior();
    await result;
    await flushQueuedTasks();

    expect(logs).toEqual(['prior async', 'sync preventDefault', 'prior done']);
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
      getSingleListener(doc, 'readystatechange').handler(createMockEvent(doc, 'readystatechange'));
      await vi.waitFor(() => {
        expect(consoleError).toHaveBeenCalled();
      });

      expect(win.qPreloadQueue).toBeUndefined();
    } finally {
      consoleError.mockRestore();
    }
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
});
