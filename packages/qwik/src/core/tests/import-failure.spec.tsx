import {
  $,
  Catch,
  component$,
  componentQrl,
  useComputedQrl,
  useSignal,
  useTask$,
  useTaskQrl,
  useVisibleTaskQrl,
  type Component,
} from '@qwik.dev/core';
import { createDocument, testTarget } from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AsyncSignal } from '../reactive/async-signal';
import { ComputedFlags } from '../reactive/flags';
import { getPlatform, setPlatform } from '../shared/platform/platform';
import { qrl as chunkQrl } from '../shared/qrl/qrl';
import * as logUtils from '../shared/utils/log';
import { delay } from '../shared/utils/promises';
// Named `render` so the test compiler finds the roots: these renders need their own document.
import { csrRenderInto as render, testRenderer, type RenderResult } from '../test-utils';

const { name } = testRenderer;

const fallback = () => $((error: any) => <p id="fallback">caught: {String(error?.message)}</p>);

const failedChunkMessage = (symbol: string) =>
  `Failed to fetch dynamically imported module: /${symbol}.js`;

const chunkFailingFirst = <T,>(failureCount: number, symbol: string, value: T) => {
  let loadCount = 0;
  const load = () =>
    ++loadCount <= failureCount
      ? Promise.reject(new TypeError(failedChunkMessage(symbol)))
      : Promise.resolve({ [symbol]: value });
  return { qrl: chunkQrl(load, symbol) as any, loadCount: () => loadCount };
};

const failingChunk = <T,>(symbol: string, value: T) => chunkFailingFirst(Infinity, symbol, value);

const chunkThrowing = (symbol: string, error: Error) =>
  chunkQrl(() => Promise.reject(error), symbol) as any;

const shownOnClick = (Child: Component) =>
  component$(() => {
    const isShown = useSignal(false);
    return (
      <div id="wrap">
        <button id="show" onClick$={() => (isShown.value = true)}>
          show
        </button>
        <span id="content">ok</span>
        {isShown.value && <Child />}
      </div>
    );
  });

let qErrors: any[] = [];
let unhandledRejections: unknown[] = [];
const recordUnhandledRejection = (reason: unknown) => unhandledRejections.push(reason);
let stopListening = () => {};
let rendered: RenderResult | undefined;
let consoleError: ReturnType<typeof vi.spyOn>;
let uncaughtError: ReturnType<typeof vi.spyOn>;

const settle = async () => {
  await rendered?.flush();
  await delay(0);
  await rendered?.flush();
  await delay(0);
};

const recordQErrors = (document: Document) => {
  const recordQError = (event: Event) => qErrors.push((event as CustomEvent).detail);
  document.addEventListener('qerror', recordQError);
  const nodeCustomEvent = globalThis.CustomEvent;
  vi.stubGlobal('CustomEvent', document.createEvent('CustomEvent').constructor);
  stopListening = () => {
    document.removeEventListener('qerror', recordQError);
    vi.stubGlobal('CustomEvent', nodeCustomEvent);
  };
};

const listenForQErrors = () => {
  const document = createDocument();
  recordQErrors(document);
  const root = document.createElement('div');
  document.body.appendChild(root);
  return { document, root };
};

const rendering = async (result: Promise<RenderResult>) => {
  rendered = await result;
  await settle();
};

// The test driver throws for a qerror nobody handled; these tests read the qerror themselves.
const click = async (selector: string) => {
  await rendered!
    .qwikLoader!.dispatch(rendered!.container.querySelector(selector)!, 'click')
    .catch(() => {});
  await settle();
};

const reportedFailures = () =>
  qErrors.map((detail) => ({
    importError: detail.importError,
    symbol: detail.symbol,
    element: detail.element?.id || detail.element?.tagName,
  }));

beforeEach(() => {
  qErrors = [];
  unhandledRejections = [];
  process.on('unhandledRejection', recordUnhandledRejection);
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  uncaughtError = vi.spyOn(logUtils, 'logErrorAndThrowAsync');
});

afterEach(async () => {
  await delay(0);
  rendered?.cleanup();
  rendered = undefined;
  stopListening();
  process.off('unhandledRejection', recordUnhandledRejection);
  consoleError.mockRestore();
  uncaughtError.mockRestore();
});

describe.runIf(name === 'csrRender')('a chunk that fails to download', () => {
  it("a task's chunk: fires one qerror and keeps the content inside a Catch", async () => {
    const taskQrl = failingChunk('s_task', () => {}).qrl;
    const Cart = component$(() => {
      useTaskQrl(taskQrl);
      return <span id="content">ok</span>;
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <div id="wrap">
          <Cart />
        </div>
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(root.querySelector('#content')).toBeTruthy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_task', element: root.tagName },
    ]);
    expect(qErrors[0].error.message).toBe(failedChunkMessage('s_task'));
  });

  it("a visible task's chunk: fires one qerror and keeps the content", async () => {
    const taskQrl = failingChunk('s_visibleTask', () => {}).qrl;
    const Cart = component$(() => {
      useVisibleTaskQrl(taskQrl, { strategy: 'document-ready' });
      return <span id="content">ok</span>;
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <div id="wrap">
          <Cart />
        </div>
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(root.querySelector('#content')).toBeTruthy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_visibleTask', element: root.tagName },
    ]);
    expect(unhandledRejections).toEqual([]);
  });

  it("a component's render chunk: fires one qerror and shows no fallback", async () => {
    const Modal = componentQrl(failingChunk('s_modal', () => <span id="modal">modal</span>).qrl);
    const Page = shownOnClick(Modal);
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Page />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));
    await click('#show');

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(root.querySelector('#content')).toBeTruthy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_modal', element: root.tagName },
    ]);
  });

  it('a computed read while rendering: the qerror names the computed', async () => {
    const computedQrl = failingChunk('s_computed', () => 'value').qrl;
    const Reader = component$(() => {
      const computed = useComputedQrl<string>(computedQrl);
      return computed.value ? <b id="reader">ready</b> : <i id="reader">empty</i>;
    });
    // A CSR component is a plain function, so it cannot be a captured `Child`.
    const Page = component$(() => {
      const isShown = useSignal(false);
      return (
        <div id="wrap">
          <button id="show" onClick$={() => (isShown.value = true)}>
            show
          </button>
          {isShown.value && <Reader />}
        </div>
      );
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Page />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));
    await click('#show');

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_computed', element: 'wrap' },
    ]);
    expect(unhandledRejections).toEqual([]);
  });

  it('a computed read in a JSX binding: fires the qerror on the element holding the binding', async () => {
    const computedQrl = failingChunk('s_boundComputed', () => 'value').qrl;
    const Reader = component$(() => {
      const computed = useComputedQrl<string>(computedQrl);
      return <b id="reader">{computed.value}</b>;
    });
    const Page = component$(() => {
      const isShown = useSignal(false);
      return (
        <div id="wrap">
          <button id="show" onClick$={() => (isShown.value = true)}>
            show
          </button>
          {isShown.value && <Reader />}
        </div>
      );
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Page />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));
    await click('#show');

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_boundComputed', element: 'reader' },
    ]);
  });

  it('a handler reading a computed whose chunk failed: the qerror names the computed, not the handler', async () => {
    const computedQrl = failingChunk('s_handlerComputed', () => 'value').qrl;
    const Reader = component$(() => {
      const computed = useComputedQrl<string>(computedQrl);
      return (
        <button id="read" onClick$={() => computed.value}>
          read
        </button>
      );
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Reader />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));
    await click('#read');

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_handlerComputed', element: 'read' },
    ]);
  });

  it('a computed nobody reads loads nothing: invalidate() on it fires no qerror and no request', async () => {
    const chunk = failingChunk('s_unreadComputed', () => 'value');
    const computedQrl = chunk.qrl;
    const Owner = component$(() => {
      const computed = useComputedQrl<string>(computedQrl);
      return (
        <button id="invalidate" onClick$={() => computed.invalidate()}>
          invalidate
        </button>
      );
    });
    const { document, root } = listenForQErrors();
    await rendering(render(Owner, document, root));
    await click('#invalidate');

    expect(qErrors).toEqual([]);
    expect(chunk.loadCount()).toBe(0);
  });

  it('two tasks waiting on one chunk each fire a qerror', async () => {
    const taskQrl = failingChunk('s_sharedTask', () => {}).qrl;
    const Cart = component$(() => {
      useTaskQrl(taskQrl);
      useTaskQrl(taskQrl);
      return <span id="content">ok</span>;
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <div id="wrap">
          <Cart />
        </div>
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_sharedTask', element: root.tagName },
      { importError: 'async', symbol: 's_sharedTask', element: root.tagName },
    ]);
  });

  it('a task that throws its own error still reaches the Catch', async () => {
    const Cart = component$(() => {
      useTask$(() => {
        throw new Error('task boom');
      });
      return <span id="content">ok</span>;
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Cart />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));

    expect(root.querySelector('#fallback')?.textContent).toBe('caught: task boom');
    expect(qErrors).toEqual([]);
  });

  it('a preload nobody awaits leaves no unhandled rejection', async () => {
    const computedQrl = failingChunk('s_preloadedComputed', () => 'value').qrl;
    const Owner = component$(() => {
      useComputedQrl<string>(computedQrl);
      return <span id="content">ok</span>;
    });
    const { document, root } = listenForQErrors();
    await rendering(render(Owner, document, root));

    expect(root.querySelector('#content')).toBeTruthy();
    expect(unhandledRejections).toEqual([]);
    expect(qErrors).toEqual([]);
  });
});

describe.runIf(name === 'csrRender')('an async computed whose chunk fails to download', () => {
  const resumedAsyncComputed = (computeQrl: any) => {
    const asyncComputed = new AsyncSignal<number>(computeQrl);
    asyncComputed.flags = ComputedFlags.Dirty | ComputedFlags.Async;
    return asyncComputed;
  };

  it('stops pending: pending is false once the import rejected', async () => {
    const asyncComputed = resumedAsyncComputed(failingChunk('s_asyncComputed', async () => 42).qrl);

    expect(asyncComputed.untrackedPending).toBe(true);
    await asyncComputed.promise();

    expect(asyncComputed.untrackedPending).toBe(false);
    expect(unhandledRejections).toEqual([]);
  });

  it('holds the failed download as its error: error is the TypeError until a load succeeds', async () => {
    const chunk = chunkFailingFirst(1, 's_erroredAsyncComputed', async () => 42);
    const asyncComputed = resumedAsyncComputed(chunk.qrl);
    await asyncComputed.promise();

    expect(asyncComputed.untrackedError).toBeInstanceOf(TypeError);
    expect(asyncComputed.untrackedError?.message).toBe(
      failedChunkMessage('s_erroredAsyncComputed')
    );

    asyncComputed.invalidate();
    await asyncComputed.promise();

    expect(asyncComputed.untrackedError).toBeUndefined();
  });

  it('loads again when invalidated: the chunk fails once, invalidate() and a read give 42 with two loads', async () => {
    const chunk = chunkFailingFirst(1, 's_recoveredAsyncComputed', async () => 42);
    const asyncComputed = resumedAsyncComputed(chunk.qrl);
    await asyncComputed.promise();

    asyncComputed.invalidate();
    await asyncComputed.promise();

    expect(asyncComputed.untrackedValue).toBe(42);
    expect(chunk.loadCount()).toBe(2);
  });
});

describe.runIf(name === 'ssrRender')('a chunk that fails to download on the server', () => {
  it('while rendering on the server: the render fails, with no qerror', async () => {
    const taskQrl = failingChunk('s_serverTask', () => {}).qrl;
    const Cart = component$(() => {
      useTaskQrl(taskQrl);
      return <span id="content">ok</span>;
    });

    await expect(testRenderer.render(Cart)).rejects.toThrow(failedChunkMessage('s_serverTask'));
    expect(qErrors).toEqual([]);
  });
});

describe.runIf(name === 'csrRender')('a chunk whose top-level code throws', () => {
  it("an Error from a task's chunk reaches the Catch", async () => {
    const taskQrl = chunkThrowing('s_throwingTask', new Error('chunk boom'));
    const Cart = component$(() => {
      useTaskQrl(taskQrl);
      return <span id="content">ok</span>;
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Cart />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));

    expect(root.querySelector('#fallback')?.textContent).toBe('caught: chunk boom');
    expect(qErrors).toEqual([]);
  });

  it("an Error from a component's render chunk reaches the Catch", async () => {
    const Modal = componentQrl(chunkThrowing('s_throwingModal', new Error('chunk boom')));
    const Page = shownOnClick(Modal);
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <Page />
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));
    await click('#show');

    expect(root.querySelector('#fallback')?.textContent).toBe('caught: chunk boom');
    expect(qErrors).toEqual([]);
  });

  it('a TypeError is still reported as a failed download', async () => {
    const taskQrl = chunkThrowing(
      's_typeErrorTask',
      new TypeError("Cannot read properties of undefined (reading 'length')")
    );
    const Cart = component$(() => {
      useTaskQrl(taskQrl);
      return <span id="content">ok</span>;
    });
    const App = component$(() => (
      <Catch fallback$={fallback()}>
        <div id="wrap">
          <Cart />
        </div>
      </Catch>
    ));
    const { document, root } = listenForQErrors();
    await rendering(render(App, document, root));

    expect(root.querySelector('#fallback')).toBeFalsy();
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: 's_typeErrorTask', element: root.tagName },
    ]);
  });
});

describe.runIf(testTarget === 'resume')('after resume', () => {
  /** Resumes, then fails the chunk imports whose symbol has `part` until `bringBack()`. */
  const resumeWithFailingChunk = async (resuming: Promise<RenderResult>, part: string) => {
    rendered = await resuming;
    recordQErrors(rendered.document);
    const platform = getPlatform();
    const chunk = { failedSymbols: [] as string[], isDown: true, bringBack: () => {} };
    chunk.bringBack = () => (chunk.isDown = false);
    setPlatform({
      ...platform,
      importSymbol: (container, url, symbol) => {
        if (!chunk.isDown || !symbol.includes(part)) {
          return platform.importSymbol(container, url, symbol);
        }
        chunk.failedSymbols.push(symbol);
        return Promise.reject(new TypeError(failedChunkMessage(symbol)));
      },
    });
    return chunk;
  };

  const clickCounterWithFailingHandler = async () => {
    const Counter = component$(() => {
      const count = useSignal(0);
      return (
        <button id="increment" onClick$={() => count.value++}>
          {count.value}
        </button>
      );
    });
    const chunk = await resumeWithFailingChunk(testRenderer.render(Counter), 'click');
    await click('#increment');
    return chunk.failedSymbols;
  };

  const CounterWithBuilder = component$(() => {
    const count = useSignal(0);
    return (
      <button id="increment" onClick$={() => count.value++}>
        {count.value + 1}
      </button>
    );
  });

  it("reports a binding's builder that fails to download: a click that changes count fires one qerror on the button", async () => {
    const chunk = await resumeWithFailingChunk(testRenderer.render(CounterWithBuilder), 'text');
    await click('#increment');

    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: chunk.failedSymbols[0], element: 'increment' },
    ]);
    expect(uncaughtError).not.toHaveBeenCalled();
    expect(unhandledRejections).toEqual([]);
  });

  it('updates the binding once the chunk is back: the builder fails once, the second click writes the text', async () => {
    const chunk = await resumeWithFailingChunk(testRenderer.render(CounterWithBuilder), 'text');
    await click('#increment');
    expect(qErrors).toHaveLength(1);
    expect(rendered!.container.querySelector('#increment')!.textContent).toBe('1');

    chunk.bringBack();
    await click('#increment');

    expect(qErrors).toHaveLength(1);
    expect(rendered!.container.querySelector('#increment')!.textContent).toBe('3');
  });

  it('reports a failed builder among several bindings of one signal: one qerror on its element, the other binding still updates', async () => {
    const Pair = component$(() => {
      const count = useSignal(0);
      return (
        <button id="increment" class={`n${count.value}`} onClick$={() => count.value++}>
          <b id="plus">{count.value + 1}</b>
        </button>
      );
    });
    const chunk = await resumeWithFailingChunk(testRenderer.render(Pair), 'class');
    await click('#increment');

    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: chunk.failedSymbols[0], element: 'increment' },
    ]);
    const button = rendered!.container.querySelector('#increment')!;
    expect(button.querySelector('#plus')!.textContent).toBe('2');
    expect(button.getAttribute('class')).toBe('n0');
    expect(uncaughtError).not.toHaveBeenCalled();

    chunk.bringBack();
    await click('#increment');

    expect(qErrors).toHaveLength(1);
    expect(button.getAttribute('class')).toBe('n2');
    expect(button.querySelector('#plus')!.textContent).toBe('3');
  });

  it("reports an attribute binding's builder that fails to download: one qerror on the element", async () => {
    const Counter = component$(() => {
      const count = useSignal(0);
      return (
        <button id="increment" class={`n${count.value}`} onClick$={() => count.value++}>
          ok
        </button>
      );
    });
    const chunk = await resumeWithFailingChunk(testRenderer.render(Counter), 'class');
    await click('#increment');

    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: chunk.failedSymbols[0], element: 'increment' },
    ]);
    expect(uncaughtError).not.toHaveBeenCalled();
  });

  it('reports a resumed task whose chunk fails: one qerror, the content stays', async () => {
    const Cart = component$(() => {
      const count = useSignal(0);
      useTask$(() => {
        count.value;
      });
      return (
        <button id="increment" onClick$={() => count.value++}>
          ok
        </button>
      );
    });
    const chunk = await resumeWithFailingChunk(testRenderer.render(Cart), 'useTask');
    await click('#increment');

    expect(reportedFailures()).toEqual([
      {
        importError: 'async',
        symbol: chunk.failedSymbols[0],
        element: rendered!.document.querySelector('[q\\:container]')!.tagName,
      },
    ]);
    expect(rendered!.container.querySelector('#increment')!.textContent).toBe('ok');
    expect(uncaughtError).not.toHaveBeenCalled();
  });

  it("reports a handler with captures by its own symbol: symbol is the handler's, not _run, on the clicked element", async () => {
    const failedSymbols = await clickCounterWithFailingHandler();

    expect(failedSymbols).toHaveLength(1);
    expect(reportedFailures()).toEqual([
      { importError: 'async', symbol: failedSymbols[0], element: 'increment' },
    ]);
  });

  it('leaves no uncaught error behind a failed handler chunk: logErrorAndThrowAsync is not called', async () => {
    await clickCounterWithFailingHandler();

    expect(uncaughtError).not.toHaveBeenCalled();
    expect(unhandledRejections).toEqual([]);
  });
});
