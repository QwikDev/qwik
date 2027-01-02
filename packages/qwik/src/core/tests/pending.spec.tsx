import {
  createDocument,
  domRender,
  emulateExecutionOfQwikFuncs,
  getTestPlatform,
  ssrRenderToDom,
  trigger,
  waitForDrain,
} from '@qwik.dev/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Fragment as Component,
  Reveal,
  Pending,
  Fragment,
  Fragment as Projection,
  Fragment as Awaited,
  component$,
  createContextId,
  Catch,
  $,
  getDomContainer,
  getPlatform,
  type JSXOutput,
  render,
  setPlatform,
  useComputed$,
  useContext,
  useContextProvider,
  Slot,
  useTask$,
  useSerializer$,
  useSignal,
  useStyles$,
  useStylesScoped$,
  useStore,
  Fragment as Signal,
  type Signal as SignalType,
  type AsyncSignal,
} from '@qwik.dev/core';
import { _DomContainer } from '@qwik.dev/core/internal';
import {
  ErrorProvider,
  emulateExecutionOfBackpatch,
  getVNodeAttrValues,
  parseStateScript,
} from '../../testing/rendering.unit-util';
import { VNodeDataChar } from '../shared/vnode-data-types';
import { useCatchStore } from '../use/use-catch-store';
import { isServerPlatform } from '../shared/platform/platform';
import { delay } from '../shared/utils/promises';
import { getScopedStyles } from '../shared/utils/scoped-stylesheet';
import { TypeIds } from '../shared/serdes/constants';
import {
  processOutOfOrderSegmentVNodeData,
  processVNodeData,
  whenVNodeDataReady,
} from '../client/process-vnode-data';
import { whenContainerDataReady } from '../client/dom-container';
import * as logUtils from '../shared/utils/log';
import type { StreamWriter, StreamingOptions } from '../../server/types';
import { SSRSegmentContainer } from '../../server/ssr-container';
import { cleanupAttrs } from '../../testing/element-fixture';

const debug = false; //true;
Error.stackTraceLimit = 100;

const collectStream = (chunks: string[]): StreamWriter => ({
  write(chunk) {
    chunks.push(chunk);
  },
});

type SsrRenderPendingStreamOptions = {
  outOfOrder?: boolean;
  streaming?: StreamingOptions;
  debug?: boolean;
  raw?: boolean;
  resume?: boolean;
  onBeforeResume?: (document: Document) => void;
};

const ssrRenderPendingStream = (
  jsx: JSXOutput,
  streamOrChunks: StreamWriter | string[],
  opts: SsrRenderPendingStreamOptions = {}
) => {
  const stream = Array.isArray(streamOrChunks) ? collectStream(streamOrChunks) : streamOrChunks;
  const streaming = opts.streaming ?? {
    inOrder: { strategy: 'disabled' } as const,
    ...(opts.outOfOrder === undefined ? {} : { outOfOrder: opts.outOfOrder }),
  };
  return ssrRenderToDom(jsx, {
    raw: opts.raw,
    debug: opts.debug ?? debug,
    stream,
    streaming,
    resume: opts.resume,
    onBeforeResume: opts.onBeforeResume,
  });
};

const loading = '<div style="display:contents"><span>Loading...</span></div>';
const OOOS_SCOPED_STYLE = `.ooos-scoped { color: red; }`;
const OOOS_RED_STYLE = '.x{color:red}';
const OOOS_BLUE_STYLE = '.x{color:blue}';

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: loops', ({ render }) => {
  const isSsr = render === ssrRenderToDom;
  const fallbackAttrs = {
    style: isSsr ? 'display: none;' : 'display:none',
  };
  const contentAttrs = (id = '1') =>
    isSsr ? { 'q:rp': id, style: 'display: contents;' } : { style: 'display:contents' };

  it('should render sync children', async () => {
    const { vNode } = await render(
      <Pending fallback$={() => <span>Loading...</span>}>
        <p>Sync content</p>
      </Pending>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <div {...fallbackAttrs}>
          <Projection ssr-required>
            <span>Loading...</span>
          </Projection>
        </div>
        <div {...contentAttrs()}>
          <Projection ssr-required>
            <p>Sync content</p>
          </Projection>
        </div>
      </Component>
    );
  });

  it('should render component children', async () => {
    const Child = component$(() => <p>Child content</p>);

    const { vNode } = await render(
      <Pending fallback$={() => <span>Loading...</span>}>
        <Child />
      </Pending>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <div {...fallbackAttrs}>
          <Projection ssr-required>
            <span>Loading...</span>
          </Projection>
        </div>
        <div {...contentAttrs()}>
          <Projection ssr-required>
            <Component ssr-required>
              <p>Child content</p>
            </Component>
          </Projection>
        </div>
      </Component>
    );
  });

  it('should render async children, never the fallback', async () => {
    const AsyncChild = component$(() => {
      const content = new Promise<JSXOutput>((resolve) => {
        setTimeout(() => resolve(<p>Async content</p>), 10);
      });
      return <>{content}</>;
    });

    const { vNode } = await render(
      <Pending fallback$={() => <span>Loading...</span>}>
        <AsyncChild />
      </Pending>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <div {...fallbackAttrs}>
          <Projection ssr-required>
            <span>Loading...</span>
          </Projection>
        </div>
        <div {...contentAttrs()}>
          <Projection ssr-required>
            <Component ssr-required>
              <Fragment ssr-required>
                <Awaited ssr-required>
                  <p>Async content</p>
                </Awaited>
              </Fragment>
            </Component>
          </Projection>
        </div>
      </Component>
    );
  });

  it('should render without a fallback', async () => {
    const { vNode } = await render(
      <Pending>
        <p>No fallback</p>
      </Pending>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <div {...fallbackAttrs} />
        <div {...contentAttrs()}>
          <Projection ssr-required>
            <p>No fallback</p>
          </Projection>
        </div>
      </Component>
    );
  });

  it('should update the fallback when a signal read by fallback$ changes', async () => {
    const Cmp = component$(() => {
      const label = useSignal('first');
      return (
        <>
          <button onClick$={() => (label.value = 'second')} />
          <Pending fallback$={() => <span>Loading {label.value}</span>}>
            <p>Content</p>
          </Pending>
        </>
      );
    });

    const { container, document } = await render(<Cmp />, { debug });
    expect(document.querySelector('span')?.textContent).toBe('Loading first');

    await trigger(document.body, 'button', 'click');
    await waitForDrain(container);

    expect(document.querySelector('span')?.textContent).toBe('Loading second');
  });

  it('should render multiple Pending boundaries independently', async () => {
    const { vNode } = await render(
      <div>
        <Pending fallback$={() => <span>Loading 1...</span>}>
          <p>Content 1</p>
        </Pending>
        <Pending fallback$={() => <span>Loading 2...</span>}>
          <p>Content 2</p>
        </Pending>
      </div>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <div>
        <Component ssr-required>
          <div {...fallbackAttrs}>
            <Projection ssr-required>
              <span>Loading 1...</span>
            </Projection>
          </div>
          <div {...contentAttrs('1')}>
            <Projection ssr-required>
              <p>Content 1</p>
            </Projection>
          </div>
        </Component>

        <Component ssr-required>
          <div {...fallbackAttrs}>
            <Projection ssr-required>
              <span>Loading 2...</span>
            </Projection>
          </div>
          <div {...contentAttrs('2')}>
            <Projection ssr-required>
              <p>Content 2</p>
            </Projection>
          </div>
        </Component>
      </div>
    );
  });

  it('should handle empty Pending', async () => {
    const { vNode } = await render(
      <div>
        <Pending fallback$={() => <span>Loading...</span>} />
      </div>,
      { debug }
    );
    expect(vNode).toMatchVDOM(
      <div>
        <Component ssr-required>
          <div {...fallbackAttrs}>
            <Projection ssr-required>
              <span>Loading...</span>
            </Projection>
          </div>
          <div {...contentAttrs()}>
            <Projection ssr-required></Projection>
          </div>
        </Component>
      </div>
    );
  });

  it('should render async JSX child directly', async () => {
    const content = Promise.resolve(<p>Resolved</p>);

    const { vNode } = await render(
      <div>
        <Pending fallback$={() => <span>Loading...</span>}>{content}</Pending>
      </div>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <div>
        <Component ssr-required>
          <div {...fallbackAttrs}>
            <Projection ssr-required>
              <span>Loading...</span>
            </Projection>
          </div>
          <div {...contentAttrs()}>
            <Projection ssr-required>
              <Awaited>
                <p>Resolved</p>
              </Awaited>
            </Projection>
          </div>
        </Component>
      </div>
    );
  });

  it('should bubble descendant throws to the nearest regular error boundary on the client', async () => {
    const Catch = component$(() => {
      const boundary = useCatchStore();
      return boundary.error ? <p>Error: {(boundary.error as Error).message}</p> : <Slot />;
    });
    const BadChild = component$(() => {
      throw new Error('boom');
    });

    if (render === ssrRenderToDom) {
      let caught: unknown;
      try {
        await render(
          <Catch>
            <div>
              <Pending fallback$={() => <span>Loading...</span>}>
                <BadChild />
              </Pending>
            </div>
          </Catch>,
          { debug }
        );
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(Error);
    } else {
      const { document } = await render(
        <Catch>
          <div>
            <Pending fallback$={() => <span>Loading...</span>}>
              <BadChild />
            </Pending>
          </div>
        </Catch>,
        { debug }
      );
      const html = document.body.innerHTML;
      expect(html).toContain('Error: boom');
      expect(html).not.toContain(loading);
    }
  });

  it('should not show fallback when Promise resolves before delay', async () => {
    const fastContent = new Promise<JSXOutput>((resolve) =>
      setTimeout(() => resolve(<p>Fast</p>), 5)
    );

    const { vNode } = await render(
      <div>
        <Pending fallback$={() => <span>Loading...</span>} delay={100}>
          {fastContent as any}
        </Pending>
      </div>,
      { debug }
    );

    expect(vNode).toMatchVDOM(
      <div>
        <Component ssr-required>
          <div {...fallbackAttrs}>
            <Projection ssr-required>
              <span>Loading...</span>
            </Projection>
          </div>
          <div {...contentAttrs()}>
            <Projection ssr-required>
              <Awaited>
                <p>Fast</p>
              </Awaited>
            </Projection>
          </div>
        </Component>
      </div>
    );
  });

  it('should keep using the generic error path when descendant throws', async () => {
    const BadChild = component$(() => {
      throw new Error('boom');
    });

    if (render === ssrRenderToDom) {
      let caught: unknown;
      try {
        await render(
          <div>
            <Pending fallback$={() => <span>Loading...</span>}>
              <BadChild />
            </Pending>
          </div>,
          { debug }
        );
      } catch (e) {
        caught = e;
      }

      expect(caught).toBeInstanceOf(Error);
    } else {
      const { document } = await render(
        <ErrorProvider>
          <div>
            <Pending fallback$={() => <span>Loading...</span>}>
              <BadChild />
            </Pending>
          </div>
        </ErrorProvider>,
        { debug }
      );

      expect(ErrorProvider.error).toBeInstanceOf(Error);
      expect(document.body.innerHTML).not.toContain(loading);
    }
  });
});

describe('ssrRenderToDom: Reveal and Pending coordination', () => {
  it('should not schedule reveal updates during SSR registration', async () => {
    const logWarnSpy = vi.spyOn(logUtils, 'logWarn').mockImplementation(() => {});

    try {
      await ssrRenderToDom(
        <Reveal order="sequential" collapsed>
          <Pending fallback$={() => <span>Loading first</span>}>
            <p>First</p>
          </Pending>
          <Pending fallback$={() => <span>Loading second</span>}>
            <p>Second</p>
          </Pending>
        </Reveal>,
        { debug }
      );

      const lateChoreWarnings = logWarnSpy.mock.calls.filter(([message]) =>
        String(message).includes('A chore was scheduled on a host element')
      );
      expect(lateChoreWarnings).toEqual([]);
    } finally {
      logWarnSpy.mockRestore();
    }
  });
});

describe('domRender: Pending client-side pause delay', () => {
  afterEach(() => {
    delete (globalThis as any).__slowContent;
    delete (globalThis as any).__slowResolve;
    delete (globalThis as any).__susToggle;
    delete (globalThis as any).__susResolve;
    delete (globalThis as any).__wrapperSlowContent;
    delete (globalThis as any).__wrapperSlowResolve;
  });

  it('should show fallback mid-flight and swap it for children on completion', async () => {
    (globalThis as any).__slowContent = new Promise<JSXOutput>((resolve) => {
      (globalThis as any).__slowResolve = resolve;
    });
    const SlowChild = component$(() => {
      return <>{(globalThis as any).__slowContent}</>;
    });

    const renderPromise = domRender(
      <div>
        <Pending fallback$={() => <span>Loading...</span>} delay={10}>
          <SlowChild />
        </Pending>
      </div>,
      { debug }
    );

    await new Promise((r) => setTimeout(r, 40));

    (globalThis as any).__slowResolve(<p>Done</p>);
    const { document, vNode } = await renderPromise;

    const html = document.querySelector('div')!.innerHTML;
    expect(html).toContain('Done');
    expect(html).not.toContain(loading);
    expect(vNode).toMatchVDOM(
      <div>
        <Component>
          <div style="display:none">
            <Projection ssr-required>
              <span>Loading...</span>
            </Projection>
          </div>
          <div style="display:contents">
            <Projection>
              <Component>
                <Fragment>
                  <Awaited>
                    <p>Done</p>
                  </Awaited>
                </Fragment>
              </Component>
            </Projection>
          </div>
        </Component>
      </div>
    );
  });

  it('should show the fallback when the deferred child is projected through a stateful wrapper component', async () => {
    (globalThis as any).__wrapperSlowContent = new Promise<JSXOutput>((resolve) => {
      (globalThis as any).__wrapperSlowResolve = resolve;
    });
    const wrapperContext = createContextId<{ renders: number }>('test-stateful-wrapper');
    const StatefulWrapper = component$(() => {
      const state = useStore({ renders: 0 });
      useContextProvider(wrapperContext, state);
      return <Slot />;
    });
    const SlowChild = component$(() => {
      return <>{(globalThis as any).__wrapperSlowContent}</>;
    });

    setPlatform(getTestPlatform());
    const document = createDocument();
    const renderPromise = render(
      document.body,
      <div>
        <Pending fallback$={() => <span>Loading...</span>} delay={10}>
          <StatefulWrapper>
            <SlowChild />
          </StatefulWrapper>
        </Pending>
      </div>
    );

    await delay(40);
    expect(document.querySelector('div')!.innerHTML).toContain(loading);

    (globalThis as any).__wrapperSlowResolve(<p>Done</p>);
    await renderPromise;

    const html = document.querySelector('div')!.innerHTML;
    expect(html).toContain('Done');
    expect(html).not.toContain(loading);
  });

  it('should show the fallback when the deferred child is wrapped in a Catch', async () => {
    (globalThis as any).__wrapperSlowContent = new Promise<JSXOutput>((resolve) => {
      (globalThis as any).__wrapperSlowResolve = resolve;
    });
    const SlowChild = component$(() => {
      return <>{(globalThis as any).__wrapperSlowContent}</>;
    });

    setPlatform(getTestPlatform());
    const document = createDocument();
    const renderPromise = render(
      document.body,
      <div>
        <Pending fallback$={() => <span>Loading...</span>} delay={10}>
          <Catch fallback$={$(() => 'error')}>
            <SlowChild />
          </Catch>
        </Pending>
      </div>
    );

    await delay(40);
    expect(document.querySelector('div')!.innerHTML).toContain(loading);

    (globalThis as any).__wrapperSlowResolve(<p>Done</p>);
    await renderPromise;

    const html = document.querySelector('div')!.innerHTML;
    expect(html).toContain('Done');
    expect(html).not.toContain(loading);
  });

  it('should show the fallback when content without a component starts to wait later', async () => {
    let finish!: () => void;
    const loaded = new Promise<void>((resolve) => (finish = resolve));
    const User = component$(() => {
      const picked = useSignal(false);
      const name = useComputed$(async () => {
        await loaded;
        return 'Ann';
      });
      return (
        <main>
          <button onClick$={() => (picked.value = true)} />
          <Pending fallback$={() => <span>Loading...</span>}>
            <p>{picked.value ? name.value : 'Nobody'}</p>
          </Pending>
        </main>
      );
    });
    const { document, container } = await domRender(<User />, { debug });
    const [fallback, content] = Array.from(document.querySelector('main')!.children).slice(1);
    expect(content.getAttribute('style')).toBe('display:contents');

    await trigger(document.body, 'button', 'click', {}, { waitForIdle: false });
    await vi.waitFor(() => expect(fallback.getAttribute('style')).toBe('display:contents'));
    expect(content.getAttribute('style')).toBe('display:none');

    finish();
    await waitForDrain(container);
    expect(fallback.getAttribute('style')).toBe('display:none');
    expect(content.getAttribute('style')).toBe('display:contents');
    expect(content.textContent).toBe('Ann');
  });

  it('should keep resolved content visible when a descendant update blocks', async () => {
    (globalThis as any).__susToggle = null as any;
    (globalThis as any).__susResolve = null as any;

    const Child = component$(() => {
      const toggle = useSignal(0);
      (globalThis as any).__susToggle = toggle;
      useTask$(({ track }) => {
        const t = track(() => toggle.value);
        if (t === 0) {
          return;
        }
        return new Promise<void>((resolve) => {
          (globalThis as any).__susResolve = resolve;
        });
      });
      return <p>value={toggle.value}</p>;
    });

    const { document, vNode } = await domRender(
      <div>
        <Pending fallback$={() => <span>Loading...</span>} delay={10}>
          <Child />
        </Pending>
      </div>,
      { debug }
    );

    let html = document.querySelector('div')!.innerHTML;
    expect(html).toContain('value=0');
    expect(html).not.toContain(loading);
    expect(vNode).toMatchVDOM(
      <div>
        <Component ssr-required>
          <div style="display:none">
            <Projection ssr-required>
              <span>Loading...</span>
            </Projection>
          </div>
          <div style="display:contents">
            <Projection ssr-required>
              <Component>
                <p>
                  value=<Signal>0</Signal>
                </p>
              </Component>
            </Projection>
          </div>
        </Component>
      </div>
    );

    const toggle = (globalThis as any).__susToggle as { value: number };
    toggle.value = 1;

    // Wait past the delay to ensure the fallback stays hidden.
    await delay(40);

    html = document.querySelector('div')!.innerHTML;
    expect(html).toContain('value=0');
    expect(html).not.toContain(loading);

    const resolveFn = (globalThis as any).__susResolve as () => void;
    expect(resolveFn).toBeDefined();
    resolveFn();
    await new Promise((r) => setTimeout(r, 10));

    html = document.querySelector('div')!.innerHTML;
    expect(html).toContain('value=1');
    expect(html).not.toContain(loading);
    expect(vNode).toMatchVDOM(
      <div>
        <Component ssr-required>
          <div style="display:none">
            <Projection ssr-required>
              <span>Loading...</span>
            </Projection>
          </div>
          <div style="display:contents">
            <Projection ssr-required>
              <Component>
                <p>
                  value=<Signal>1</Signal>
                </p>
              </Component>
            </Projection>
          </div>
        </Component>
      </div>
    );
  });

  it('should keep projected button interactive when Slot is wrapped in Pending', async () => {
    const Child = component$(() => (
      <Pending>
        <Slot />
      </Pending>
    ));

    const Parent = component$(() => {
      const counter = useSignal(0);
      return (
        <Child>
          <button onClick$={() => counter.value++}>{counter.value}</button>
        </Child>
      );
    });

    const { container, document, vNode } = await domRender(<Parent />, { debug });

    await trigger(document.body, 'button', 'click');
    await waitForDrain(container);

    expect(vNode).toMatchVDOM(
      <Component>
        <Component>
          <Component>
            <div style="display:none" />
            <div style="display:contents">
              <Projection ssr-required>
                <Fragment>
                  <button>
                    <Signal>1</Signal>
                  </button>
                </Fragment>
              </Projection>
            </div>
          </Component>
        </Component>
      </Component>
    );
  });
});

describe('ssrRenderToDom: out-of-order Pending', () => {
  const runOutOfOrderScripts = (html: string) => {
    const document = createDocument({ html });
    executeOutOfOrderScripts(document);
    return document;
  };

  const executeOutOfOrderScripts = (document: Document) => {
    const scripts = Array.from(
      document.querySelectorAll('script[type="text/javascript"]'),
      (script) => script.textContent || ''
    );
    const qDocument = document as Document & {
      qProcessOOOS?: (boundaryId: number, content: Element | null) => void;
    };
    const previousProcessOOOS = qDocument.qProcessOOOS;
    qDocument.qProcessOOOS = (boundaryId, content) => {
      processOutOfOrderSegmentVNodeData(document, String(boundaryId), content);
      previousProcessOOOS?.(boundaryId, content);
    };
    try {
      // eslint-disable-next-line no-new-func
      new Function('document', scripts.join('\n'))(document);
    } finally {
      qDocument.qProcessOOOS = previousProcessOOOS;
    }
  };

  const executeOutOfOrderScriptsWithoutVNodeProcessing = (document: Document) => {
    const scripts = Array.from(
      document.querySelectorAll('script[type="text/javascript"]'),
      (script) => script.textContent || ''
    );
    const qDocument = document as Document & {
      qProcessOOOS?: (boundaryId: number, content: Element | null) => void;
    };
    const previousProcessOOOS = qDocument.qProcessOOOS;
    qDocument.qProcessOOOS = undefined;
    try {
      // eslint-disable-next-line no-new-func
      new Function('document', scripts.join('\n'))(document);
    } finally {
      qDocument.qProcessOOOS = previousProcessOOOS;
    }
  };

  const getParagraphHost = (document: Document, text: string) =>
    Array.from(document.querySelectorAll('p')).find((node) => node.textContent === text)!
      .parentElement as HTMLElement;

  it('should not use out-of-order streaming when outOfOrder is false', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <button>Waiting</button>}>
          <Slow />
        </Pending>
      </main>,
      chunks,
      { outOfOrder: false }
    );

    resolveSlow(<section>Done</section>);
    await renderPromise;

    const html = chunks.join('');
    expect(html).toContain('Done');
    expect(html).not.toContain('q:rp=');
    expect(html).not.toContain('q:r=');
    expect(html).not.toContain('qO(');
  });

  it('should use out-of-order streaming by default when Pending is enabled', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <button>Waiting default</button>}>
          <Slow />
        </Pending>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting default'));
    expect(chunks.join('')).not.toContain('Done default');

    resolveSlow(<section>Done default</section>);
    await renderPromise;

    const html = chunks.join('');
    expect(html).toContain('Done default');
    expect(html).toContain('q:rp="1"');
    expect(html).toContain('<template q:r="1"></template>');
    expect(html).toContain('qO(1)');
  });

  const renderShellWhileSegmentIsBuffered = async (renderShared: () => JSXOutput) => {
    let resolveSegment!: (value: JSXOutput) => void;
    const segmentContent = new Promise<JSXOutput>((resolve) => {
      resolveSegment = resolve;
    });
    let resolveSegmentTail!: (value: JSXOutput) => void;
    const segmentTail = new Promise<JSXOutput>((resolve) => {
      resolveSegmentTail = resolve;
    });
    let resolveShellTail!: (value: JSXOutput) => void;
    const shellTail = new Promise<JSXOutput>((resolve) => {
      resolveShellTail = resolve;
    });
    const Segment = component$(() => <>{segmentContent}</>);
    const SegmentTail = component$(() => <>{segmentTail}</>);
    const ShellTail = component$(() => <>{shellTail}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <p>Waiting buffered segment</p>}>
          <Segment />
        </Pending>
        <ShellTail />
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting buffered segment'));
    resolveSegment(
      <>
        {renderShared()}
        <p>Segment after shared</p>
        <SegmentTail />
      </>
    );
    await delay(10);
    resolveShellTail(renderShared());
    await delay(10);
    resolveSegmentTail(<span>Segment done</span>);
    await renderPromise;

    const segmentChunk = chunks.findIndex((chunk) => chunk.includes('qO(1)'));
    return chunks.slice(0, segmentChunk).join('');
  };

  it('should register click for shell content while a segment with a click handler is buffered', async () => {
    const Shared = component$(() => <button onClick$={() => {}}>Shared click</button>);

    const shellHtml = await renderShellWhileSegmentIsBuffered(() => <Shared />);

    expect(shellHtml).toContain('Shared click');
    expect(shellHtml).toContain('"e:click"');
  });

  it('should write the scoped style for shell content while a segment with that style is buffered', async () => {
    const Shared = component$(() => {
      useStylesScoped$(OOOS_SCOPED_STYLE);
      return <strong class="ooos-scoped">Shared style</strong>;
    });

    const shellHtml = await renderShellWhileSegmentIsBuffered(() => <Shared />);

    expect(shellHtml).toContain('Shared style');
    expect(shellHtml).toMatch(/<style q:style="[^"]+"/);
  });

  it('should apply a global style once when sibling segments share it', async () => {
    const Red = component$(() => {
      useStyles$(OOOS_RED_STYLE);
      return <p class="x">Red</p>;
    });
    const Blue = component$(() => {
      useStyles$(OOOS_BLUE_STYLE);
      return <p class="x">Blue</p>;
    });
    const resolvers: (() => void)[] = [];
    const deferred = (content: JSXOutput) =>
      new Promise<JSXOutput>((resolve) => resolvers.push(() => resolve(content)));
    const first = deferred(<Red />);
    const second = deferred(<Blue />);
    const third = deferred(<Red />);
    const First = component$(() => <>{first}</>);
    const Second = component$(() => <>{second}</>);
    const Third = component$(() => <>{third}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending>
          <First />
        </Pending>
        <Pending>
          <Second />
        </Pending>
        <Pending>
          <Third />
        </Pending>
      </main>,
      chunks
    );
    await delay(10);
    for (let i = 0; i < resolvers.length; i++) {
      resolvers[i]();
      await delay(10);
    }
    const { document } = await renderPromise;

    const styles = Array.from(document.querySelectorAll('style')).map((style) => style.textContent);
    expect(styles.filter(Boolean)).toEqual([OOOS_RED_STYLE, OOOS_BLUE_STYLE]);
    expect(Array.from(document.querySelectorAll('p.x')).map((p) => p.textContent)).toEqual([
      'Red',
      'Blue',
      'Red',
    ]);
  });

  it('should emit the out-of-order executor only once for multiple segments', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    const First = component$(() => <>{first}</>);
    const Second = component$(() => <>{second}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <p>First waiting</p>}>
          <First />
        </Pending>
        <Pending fallback$={() => <p>Second waiting</p>}>
          <Second />
        </Pending>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('First waiting'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('Second waiting'));
    resolveFirst(<section>First done</section>);
    resolveSecond(<section>Second done</section>);
    await renderPromise;

    const html = chunks.join('');
    const executorMatches = html.match(/globalThis\.qO\|\|globalThis\.qO\.d!==document/g) || [];
    expect(executorMatches.length).toBe(1);
    expect(html).toContain('qO(1)');
    expect(html).toContain('qO(2)');
  });

  it('should stream fallback and shell before slow content resolves', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <h1>Title</h1>
        <Pending fallback$={() => <button>Waiting</button>}>
          <Slow />
        </Pending>
        <footer>Footer</footer>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('Footer'));
    expect(chunks.join('')).not.toContain('Done');

    resolveSlow(<section>Done</section>);
    const { document } = await renderPromise;
    const html = chunks.join('');
    expect(html).not.toContain('q:sus');
    expect(html).not.toContain('q:f=');
    expect(html).toContain('<div style="display:contents"');
    expect(html).toContain('q:rp="1"');
    expect(html).toContain('<template q:r="1"></template>');
    expect(html).toContain('<template q:r="1">');
    expect(html).toContain('qO(1)');
    expect(html).toContain('Done');

    const fallbackHost = document.querySelector('button')!.parentElement as HTMLElement;
    const contentHost = document.querySelector('section')!.parentElement as HTMLElement;
    expect(fallbackHost.style.display).toBe('none');
    expect(contentHost.style.display).toBe('contents');
  });

  it('should not write resolved content inside an svg the shell is still rendering', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    let resolveIcon!: (value: JSXOutput) => void;
    const icon = new Promise<JSXOutput>((resolve) => {
      resolveIcon = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const Icon = component$(() => <>{icon}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <button>Waiting</button>}>
          <Slow />
        </Pending>
        <svg>
          <path d="M2 2h20" />
          <Icon />
        </svg>
      </main>,
      chunks
    );

    await delay(10);
    resolveSlow(<p id="ooos-svg-content">Done</p>);
    await delay(10);
    resolveIcon(<circle r="10" />);
    const { document } = await renderPromise;

    const html = chunks.join('');
    expect(html.lastIndexOf('<template q:r="1">')).toBeGreaterThan(html.indexOf('</svg>'));
    const contentHost = document.querySelector('#ooos-svg-content')!.parentElement as HTMLElement;
    expect(contentHost.style.display).toBe('contents');
  });

  it('should not write resolved content inside an svg the shell enters while it finalizes', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    let resolveGate!: (value: JSXOutput) => void;
    const gate = new Promise<JSXOutput>((resolve) => {
      resolveGate = resolve;
    });
    let resolveIcon!: (value: JSXOutput) => void;
    const icon = new Promise<JSXOutput>((resolve) => {
      resolveIcon = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const Gate = component$(() => <>{gate}</>);
    const Icon = component$(() => <>{icon}</>);
    const chunks: string[] = [];
    const finalize = SSRSegmentContainer.prototype.$finalizeOutOfOrderSegment$;
    // Let the shell enter the svg while the segment is still finalizing.
    const finalizeSpy = vi
      .spyOn(SSRSegmentContainer.prototype, '$finalizeOutOfOrderSegment$')
      .mockImplementation(async function (this: SSRSegmentContainer, ...args) {
        const result = await finalize.apply(this, args);
        resolveGate(
          <svg>
            <Icon />
          </svg>
        );
        await delay(10);
        return result;
      });

    try {
      const renderPromise = ssrRenderPendingStream(
        <main>
          <Pending fallback$={() => <button>Waiting</button>}>
            <Slow />
          </Pending>
          <Gate />
        </main>,
        chunks
      );

      await delay(10);
      resolveSlow(<p id="ooos-svg-race-content">Done</p>);
      await delay(30);
      resolveIcon(<circle r="10" />);
      const { document } = await renderPromise;

      expect(finalizeSpy).toHaveBeenCalled();
      const html = chunks.join('');
      expect(html.lastIndexOf('<template q:r="1">')).toBeGreaterThan(html.indexOf('</svg>'));
      const contentHost = document.querySelector('#ooos-svg-race-content')!
        .parentElement as HTMLElement;
      expect(contentHost.style.display).toBe('contents');
    } finally {
      finalizeSpy.mockRestore();
    }
  });

  describe('`<Pending>` content that becomes ready while the state script is open', () => {
    let openState!: () => void;

    beforeEach(() => {
      const stateIsOpen = new Promise<void>((resolve) => {
        openState = resolve;
      });
      const finalize = SSRSegmentContainer.prototype.$finalizeOutOfOrderSegment$;
      vi.spyOn(SSRSegmentContainer.prototype, '$finalizeOutOfOrderSegment$').mockImplementation(
        async function (this: SSRSegmentContainer, ...args) {
          const result = await finalize.apply(this, args);
          await stateIsOpen;
          return result;
        }
      );
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    const renderPage = async (page: JSXOutput) => {
      let html = '';
      const { document } = await ssrRenderToDom(
        <main>
          {page}
          {delay(10).then(() => (
            <footer>Footer</footer>
          ))}
        </main>,
        {
          debug,
          streaming: { inOrder: { strategy: 'direct' }, outOfOrder: true },
          stream: {
            write(chunk) {
              html += chunk;
              if (chunk.includes('qwik/state')) {
                openState();
              }
            },
          },
        }
      );
      const stateScript = document.querySelector('script[type="qwik/state"]')!;
      return { document, html, stateScript };
    };

    const Counter = component$(() => {
      const count = useSignal(1);
      return (
        <>
          <button onClick$={() => count.value++} />
          <Pending fallback$={() => <i>Loading</i>}>
            <p>{count.value}</p>
          </Pending>
        </>
      );
    });

    it('GIVEN a count of 1 in the `<Pending>` WHEN the server sends the page THEN `<p>1</p>` comes after the `</script>` of the state', async () => {
      const { document, html } = await renderPage(<Counter />);

      const stateEnd = html.indexOf('</script>', html.indexOf('type="qwik/state"'));
      expect(html.indexOf('<p')).toBeGreaterThan(stateEnd);
      expect(document.querySelector('p')?.textContent).toBe('1');
    });

    it('GIVEN a count of 1 in the `<Pending>` WHEN the user clicks the button on the loaded page THEN the state script is complete and the count shows 2', async () => {
      const { document, stateScript } = await renderPage(<Counter />);
      expect(() => parseStateScript(stateScript)).not.toThrow();

      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('p')?.textContent).toBe('2');
    });

    it('GIVEN content in a `<Catch>` WHEN it throws "no count" THEN the state script is complete and the page shows "no count"', async () => {
      const failed = delay(5).then((): JSXOutput => {
        throw new Error('no count');
      });

      const { document, stateScript } = await renderPage(
        <Catch fallback$={(error) => <b>{error.message}</b>}>
          <Pending fallback$={() => <i>Loading</i>}>{failed}</Pending>
        </Catch>
      );

      expect(() => parseStateScript(stateScript)).not.toThrow();
      expect(document.querySelector('b')?.textContent).toBe('no count');
    });

    it('GIVEN a `useSerializer$` WHEN its async `serialize` returns `<img src="x">` THEN the text stays in the state script and the page has no `<img>`', async () => {
      const Bio = component$(() => {
        const bio = useSerializer$<{ text: string }, string | Promise<string>>({
          initial: '<img src="x">',
          deserialize: (text) => ({ text }),
          serialize: ({ text }) => delay(20).then(() => text),
        });
        return (
          <>
            <button title={bio.value.text} onClick$={() => bio.value.text} />
            <Pending fallback$={() => <i>Loading</i>}>
              <p>Ready</p>
            </Pending>
          </>
        );
      });

      const { document, stateScript } = await renderPage(<Bio />);

      expect(document.querySelectorAll('img')).toHaveLength(0);
      expect(stateScript.textContent).toMatch(/(<|\\u003c)img src/);
      expect(document.querySelector('p')?.textContent).toBe('Ready');
    });
  });

  it('should reveal delayed fallback with a backpatch when content is still pending', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending
          fallback$={() => <button id="ooos-delay-fallback">Delayed waiting</button>}
          delay={10}
        >
          <Slow />
        </Pending>
        <footer>Footer</footer>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Delayed waiting'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('Footer'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/backpatch"'));

    const shellHtml = chunks.join('');
    expect(shellHtml).toContain('<div style="display:none"');
    expect(shellHtml).toContain('"style","display:contents"');
    const document = createDocument({ html: shellHtml });
    const scripts = Array.from(
      document.querySelectorAll('script[type="text/javascript"]'),
      (script) => script.textContent || ''
    );
    // eslint-disable-next-line no-new-func
    new Function('document', 'debug', scripts.join('\n'))(document, false);
    emulateExecutionOfBackpatch(document);
    const fallbackHost = document.querySelector('#ooos-delay-fallback')!
      .parentElement as HTMLElement;
    expect(fallbackHost.style.display).toBe('contents');

    resolveSlow(<section>Delayed done</section>);
    await renderPromise;
  });

  it('should not emit delayed fallback backpatch when content resolves before delay', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending
          fallback$={() => <button id="ooos-fast-delay-fallback">Fast waiting</button>}
          delay={10_000}
        >
          <Slow />
        </Pending>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Fast waiting'));
    resolveSlow(<section id="ooos-fast-delay-content">Fast done</section>);
    const { document } = await renderPromise;

    const html = chunks.join('');
    expect(html).toContain('<div style="display:none"');
    expect(html).not.toContain('type="qwik/backpatch"');
    const fallbackHost = document.querySelector('#ooos-fast-delay-fallback')!
      .parentElement as HTMLElement;
    const contentHost = document.querySelector('#ooos-fast-delay-content')!
      .parentElement as HTMLElement;
    expect(fallbackHost.style.display).toBe('none');
    expect(contentHost.style.display).toBe('contents');
  });

  it('should not emit delayed fallback backpatch when delayed Pending has no fallback', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending delay={10}>
          <Slow />
        </Pending>
        <footer>Footer</footer>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Footer'));
    await delay(40);
    expect(chunks.join('')).not.toContain('type="qwik/backpatch"');

    resolveSlow(<section id="ooos-no-fallback-delay-content">No fallback done</section>);
    const { document } = await renderPromise;

    const html = chunks.join('');
    expect(html).not.toContain('type="qwik/backpatch"');
    const contentHost = document.querySelector('#ooos-no-fallback-delay-content')!
      .parentElement as HTMLElement;
    expect(contentHost.style.display).toBe('contents');
  });

  it.each([false, true])('should preserve zero content with outOfOrder=%s', async (outOfOrder) => {
    const { document } = await ssrRenderToDom(
      <main>
        <Pending>{0}</Pending>
      </main>,
      { debug, streaming: { outOfOrder } }
    );
    const contentHost = document.querySelector('main > div:last-of-type')!;
    expect(contentHost.firstChild?.nodeValue).toBe('0');
  });

  it.each([
    { outOfOrder: false, deferred: false },
    { outOfOrder: true, deferred: false },
    { outOfOrder: true, deferred: true },
  ])(
    'keeps resolved content after its owner updates ($outOfOrder, $deferred)',
    async ({ outOfOrder, deferred }) => {
      let resolveContent!: () => void;
      const ready = new Promise<void>((resolve) => {
        resolveContent = resolve;
      });
      const Child = component$<{ value: SignalType<string> }>((props) => {
        const count = useSignal(0);
        const content = (
          <button id="preserved-content" onClick$={() => count.value++}>
            {props.value.value}:{count.value}
          </button>
        );
        return deferred && isServerPlatform() ? <>{ready.then(() => content)}</> : content;
      });
      const App = component$(() => {
        const on = useSignal(false);
        const value = useSignal('hello');
        return (
          <main>
            <button id="toggle-owner" onClick$={() => (on.value = !on.value)}>
              toggle
            </button>
            <button id="update-value" onClick$={() => (value.value = 'updated')}>
              update
            </button>
            {on.value && <b id="owner-updated">on</b>}
            <Pending fallback$={() => <span id="preserved-fallback">loading</span>}>
              <Child value={value} />
            </Pending>
            <footer>owner shell</footer>
          </main>
        );
      });
      const chunks: string[] = [];
      const rendered = ssrRenderPendingStream(<App />, chunks, { outOfOrder });
      if (deferred) {
        await vi.waitFor(() => expect(chunks.join('')).toContain('owner shell'));
      }
      resolveContent();
      const { document } = await rendered;
      if (deferred) {
        expect(chunks.join('')).toContain('q:patch');
      }
      const content = document.querySelector('#preserved-content');
      const fallbackHost = document.querySelector('#preserved-fallback')!.parentElement!;
      const contentHost = content!.parentElement!;
      expect(fallbackHost.style.display).toBe('none');
      expect(contentHost.style.display).toBe('contents');

      await trigger(document.body, '#preserved-content', 'click');
      await trigger(document.body, '#toggle-owner', 'click');
      expect(document.querySelector('#owner-updated')?.textContent).toBe('on');
      expect(document.querySelectorAll('#preserved-content')).toHaveLength(1);
      expect(document.querySelector('#preserved-content')).toBe(content);
      expect(content?.textContent).toBe('hello:1');
      expect(fallbackHost.style.display).toBe('none');
      expect(contentHost.style.display).toBe('contents');

      await trigger(document.body, '#update-value', 'click');
      expect(content?.textContent).toBe('updated:1');
    }
  );

  it('should show a numeric zero fallback immediately during initial loading', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => 0} delay={0}>
          <Slow />
        </Pending>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('>0</div>'));
    expect(chunks.join('')).toContain('<div style="display:contents"');
    expect(chunks.join('')).not.toContain('type="qwik/backpatch"');

    resolveSlow(<section>Immediate done</section>);
    await renderPromise;
  });

  it('should stream resolved HTML and segment vnode data before root state when ready early', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    let releaseFirstFlush!: () => void;
    let flushes = 0;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <main>
          <button onClick$={() => count.value++}>{count.value}</button>
          <Pending
            fallback$={() => (
              <button
                onClick$={() => {
                  // do nothing, workaround for the optimizer bug
                  globalThis;
                }}
              >
                Waiting
              </button>
            )}
          >
            <Slow />
          </Pending>
          <footer>Footer</footer>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <App />,
      {
        write(chunk) {
          chunks.push(chunk);
          flushes++;
          if (flushes === 1) {
            return new Promise<void>((resolve) => {
              releaseFirstFlush = resolve;
            });
          }
        },
      },
      { resume: false }
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting'));
    resolveSlow(<button onClick$={() => undefined}>Done early</button>);
    await vi.waitFor(() => expect(releaseFirstFlush).toBeDefined());
    releaseFirstFlush();
    await renderPromise;

    const html = chunks.join('');
    const resolvedHtmlIndex = html.indexOf('<template q:r="1">');
    const swapIndex = html.indexOf('qO(1)');
    const segmentVnodeIndex = html.indexOf('type="qwik/vnode" q:r="1"');
    const rootStateIndex = html.indexOf('type="qwik/state"');
    const swapChunkIndex = chunks.findIndex((chunk) => chunk.includes('qO(1)'));
    const rootStateChunkIndex = chunks.findIndex((chunk) => chunk.includes('type="qwik/state"'));

    expect(resolvedHtmlIndex).toBeGreaterThan(-1);
    expect(swapIndex).toBeGreaterThan(resolvedHtmlIndex);
    expect(segmentVnodeIndex).toBeGreaterThan(resolvedHtmlIndex);
    expect(rootStateIndex).toBeGreaterThan(-1);
    expect(swapChunkIndex).toBeGreaterThan(-1);
    expect(rootStateChunkIndex).toBeGreaterThan(-1);
    expect(html).not.toContain('q:patch');
  });

  it('should resume tasks in an early-finalized segment after delayed vnode data is emitted', async () => {
    let resolveSegment!: (value: JSXOutput) => void;
    let resolveRoot!: (value: JSXOutput) => void;
    const segment = new Promise<JSXOutput>((resolve) => {
      resolveSegment = resolve;
    });
    const root = new Promise<JSXOutput>((resolve) => {
      resolveRoot = resolve;
    });
    (globalThis as any).__ooosUnitEarlySegmentClicks = 0;

    const Slow = component$(() => {
      const count = useSignal(0);
      useTask$(({ track }) => {
        (globalThis as any).__ooosUnitEarlySegmentClicks = track(() => count.value);
      });
      return (
        <>
          {segment}
          <button id="ooos-unit-early-segment-button" onClick$={() => count.value++}>
            Touch early segment
          </button>
        </>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <p>Waiting early segment</p>}>
          <Slow />
        </Pending>
        {root}
      </main>,
      chunks
    );

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting early segment'));
      resolveSegment(<span id="ooos-unit-early-segment-ready">Early ready</span>);
      await vi.waitFor(() => expect(chunks.join('')).toContain('qO(1)'));
      expect(chunks.join('')).not.toContain('type="qwik/vnode" q:r="1"');
      resolveRoot(<footer>Root ready</footer>);
      const { document, container } = await renderPromise;
      const html = chunks.join('');

      expect(html.indexOf('qO(1)')).toBeGreaterThan(-1);
      expect(html.indexOf('type="qwik/vnode" q:r="1"')).toBeGreaterThan(html.indexOf('qO(1)'));
      expect(document.querySelector('#ooos-unit-early-segment-ready')).not.toBeNull();

      await trigger(container.element, '#ooos-unit-early-segment-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitEarlySegmentClicks).toBe(1);
    } finally {
      resolveSegment(<span id="ooos-unit-early-segment-ready">Early ready</span>);
      resolveRoot(<footer>Root ready</footer>);
      await renderPromise;
      delete (globalThis as any).__ooosUnitEarlySegmentClicks;
    }
  });

  it('should resume early and late segments without shifting state roots', async () => {
    let resolveRoot!: (value: JSXOutput) => void;
    let resolveSlow!: (value: string) => void;
    const root = new Promise<JSXOutput>((resolve) => {
      resolveRoot = resolve;
    });
    const slow = new Promise<string>((resolve) => {
      resolveSlow = resolve;
    });
    const Fast = component$(() => {
      const value = useComputed$(async () => 'fast');
      const count = useSignal(0);
      return (
        <button id="early-counter" onClick$={() => count.value++}>
          {value.value} {count.value}
        </button>
      );
    });
    const Slow = component$(() => {
      const value = useComputed$(() => slow);
      const count = useSignal(0);
      return (
        <button id="late-counter" onClick$={() => count.value++}>
          {value.value} {count.value}
        </button>
      );
    });
    const chunks: string[] = [];
    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <p>Waiting fast</p>}>
          <Fast />
        </Pending>
        <Pending fallback$={() => <p>Waiting slow</p>}>
          <Slow />
        </Pending>
        {root}
      </main>,
      chunks
    );

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('qO(1)'));
      expect(chunks.join('')).not.toContain('type="qwik/state"');
      resolveRoot(<footer>Root ready</footer>);
      await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
      resolveSlow('slow');
      const { document, container } = await renderPromise;

      const counters = [
        ['early-counter', 'fast'],
        ['late-counter', 'slow'],
      ];
      for (let i = 0; i < counters.length; i++) {
        const [id, label] = counters[i];
        expect(document.querySelector(`#${id}`)?.textContent).toBe(`${label} 0`);
        await trigger(container.element, `#${id}`, 'click');
        await trigger(container.element, `#${id}`, 'click');
        await waitForDrain(container);
        expect(document.querySelector(`#${id}`)?.textContent).toBe(`${label} 2`);
      }
    } finally {
      resolveRoot(<footer>Root ready</footer>);
      resolveSlow('slow');
      await renderPromise;
    }
  });

  it('should keep a component after the segment parent element reactive', async () => {
    const Slow = component$(() => {
      const data = useComputed$(async () => {
        await delay(10);
        return 'resolved';
      });
      return <p>{data.value}</p>;
    });
    const Counter = component$(() => {
      const count = useSignal(0);
      return <button onClick$={() => count.value++}>count: {count.value}</button>;
    });
    const chunks: string[] = [];

    const { document, container } = await ssrRenderPendingStream(
      <>
        <main>
          <Pending fallback$={() => <p>loading…</p>}>
            <Slow />
          </Pending>
        </main>
        <Counter />
      </>,
      chunks
    );

    expect(chunks.join('')).toContain('qO(1)');
    expect(getParagraphHost(document, 'resolved')).not.toBeUndefined();
    await trigger(container.element, 'button', 'click');
    expect(document.querySelector('button')!.textContent).toBe('count: 1');
  });

  it('should preserve a slow root forward ref when a later segment has a faster forward ref', async () => {
    let resolveRootPromise!: (value: string) => void;
    let resolveSegment!: (value: JSXOutput) => void;
    const rootPromise = new Promise<string>((resolve) => {
      resolveRootPromise = resolve;
    });
    const segmentGate = new Promise<JSXOutput>((resolve) => {
      resolveSegment = resolve;
    });
    const segmentPromise = Promise.resolve('fast segment promise');
    (globalThis as any).__ooosUnitSlowForwardRefValue = '';
    (globalThis as any).__ooosUnitFastForwardRefValue = '';

    const SegmentContent = component$(() => {
      const fast = useSignal<Promise<string>>(segmentPromise);
      return (
        <button
          id="ooos-unit-fast-forward-ref-button"
          onClick$={async () => {
            (globalThis as any).__ooosUnitFastForwardRefValue = await fast.value;
          }}
        >
          Read fast forward ref
        </button>
      );
    });
    const Slow = component$(() => <>{segmentGate}</>);
    const App = component$(() => {
      const slow = useSignal<Promise<string>>(rootPromise);
      return (
        <main>
          <button
            id="ooos-unit-slow-forward-ref-button"
            onClick$={async () => {
              (globalThis as any).__ooosUnitSlowForwardRefValue = await slow.value;
            }}
          >
            Read slow forward ref
          </button>
          <Pending fallback$={() => <p>Waiting forward refs</p>}>
            <Slow />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];
    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting forward refs'));
      resolveRootPromise('slow root promise');
      resolveSegment(<SegmentContent />);
      const { document, container } = await renderPromise;
      const { vNode } = await ssrRenderToDom(<App />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <main>
            <button id="ooos-unit-slow-forward-ref-button">Read slow forward ref</button>
            <Component ssr-required>
              <div style="display: none;">
                <Projection ssr-required>
                  <p>Waiting forward refs</p>
                </Projection>
              </div>
              {/* @ts-ignore-next-line */}
              <div q:rp="1" style="display: contents;">
                <Projection ssr-required>
                  <Component>
                    <Fragment ssr-required>
                      <Awaited>
                        <Component>
                          <Fragment ssr-required>
                            <Fragment ssr-required>
                              <button id="ooos-unit-fast-forward-ref-button">
                                Read fast forward ref
                              </button>
                            </Fragment>
                          </Fragment>
                        </Component>
                      </Awaited>
                    </Fragment>
                  </Component>
                </Projection>
              </div>
            </Component>
          </main>
        </Component>
      );

      const rootStateScript = document.querySelector('script[type="qwik/state"]:not([q\\:patch])');
      const segmentStateScript = document.querySelector(
        'script[type="qwik/state"][q\\:patch][q\\:r]'
      );
      expect(rootStateScript).not.toBeNull();
      expect(segmentStateScript).not.toBeNull();
      expect(parseStateScript(rootStateScript!) as unknown[]).toContain(TypeIds.ForwardRefs);
      const segmentPatch = parseStateScript(segmentStateScript!) as unknown[];
      const segmentRoots = segmentPatch[1] as unknown[];
      const segmentForwardRefs = segmentPatch[2] as unknown[];
      const hasForwardRef = (value: unknown): boolean =>
        Array.isArray(value) &&
        value.some(
          (item, index) =>
            (item === TypeIds.ForwardRef && value[index + 1] === 1) || hasForwardRef(item)
        );
      expect(segmentForwardRefs.length).toBe(1);
      expect(hasForwardRef(segmentRoots)).toBe(true);

      await trigger(container.element, '#ooos-unit-slow-forward-ref-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitSlowForwardRefValue).toBe('slow root promise');

      await trigger(container.element, '#ooos-unit-fast-forward-ref-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitFastForwardRefValue).toBe('fast segment promise');
    } finally {
      resolveRootPromise('slow root promise');
      resolveSegment(<SegmentContent />);
      await renderPromise;
      delete (globalThis as any).__ooosUnitSlowForwardRefValue;
      delete (globalThis as any).__ooosUnitFastForwardRefValue;
    }
  });

  it('should stream sibling task-backed boundaries as each task resolves once', async () => {
    const firstResolvers: Array<() => void> = [];
    const secondResolvers: Array<() => void> = [];
    (globalThis as any).__ooosTaskFirstResolvers = firstResolvers;
    (globalThis as any).__ooosTaskSecondResolvers = secondResolvers;

    const First = component$(() => {
      useTask$(() => {
        return new Promise<void>((resolve) => {
          (globalThis as any).__ooosTaskFirstResolvers.push(resolve);
        });
      });
      return <p>First task ready</p>;
    });
    const Second = component$(() => {
      useTask$(() => {
        return new Promise<void>((resolve) => {
          (globalThis as any).__ooosTaskSecondResolvers.push(resolve);
        });
      });
      return <p>Second task ready</p>;
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending fallback$={() => <p>First waiting</p>}>
          <First />
        </Pending>
        <Pending fallback$={() => <p>Second waiting</p>}>
          <Second />
        </Pending>
      </main>,
      chunks
    );

    try {
      await vi.waitFor(() => expect(firstResolvers.length).toBe(1));
      await vi.waitFor(() => expect(secondResolvers.length).toBe(1));
      firstResolvers.shift()!();
      await vi.waitFor(() => expect(chunks.join('')).toContain('First task ready'));
      expect(chunks.join('')).not.toContain('Second task ready');

      secondResolvers.shift()!();
      await renderPromise;
      expect(chunks.join('')).toContain('Second task ready');
      expect(firstResolvers.length).toBe(0);
      expect(secondResolvers.length).toBe(0);
    } finally {
      while (firstResolvers.length) {
        firstResolvers.shift()!();
      }
      while (secondResolvers.length) {
        secondResolvers.shift()!();
      }
      delete (globalThis as any).__ooosTaskFirstResolvers;
      delete (globalThis as any).__ooosTaskSecondResolvers;
    }
  });

  it('should emit compact segment vnode attributes', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Pending
          fallback$={() => (
            <button
              onClick$={() => {
                // do nothing, workaround for the optimizer bug
                globalThis;
              }}
            >
              Fallback
            </button>
          )}
        >
          <Slow />
        </Pending>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Fallback'));
    resolveSlow(<button onClick$={() => undefined}>Resolved</button>);
    await renderPromise;
    const html = chunks.join('');
    expect(html).not.toContain('q:s=');
    expect(html).toContain('type="qwik/vnode" q:r="1"');
    expect(html).not.toContain('type="qwik/vnode" q:r="1" q:o=');
    expect(html).not.toContain('q:segment');
    expect(html).not.toContain('q:pending');
    const document = createDocument({ html });
    const segment = document.querySelector('script[type="qwik/vnode"][q\\:r="1"]')!;
    expect(segment.textContent).not.toMatch(/\?[^{}]*~/);
  });

  it('should replay projected Slot children when resolved content is rendered later', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const Boundary = component$(() => (
      <Pending fallback$={() => <p>Waiting slot</p>}>
        <Slot />
      </Pending>
    ));
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Boundary>
          <Slow />
        </Boundary>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting slot'));
    expect(chunks.join('')).not.toContain('Slotted done');

    resolveSlow(<strong>Slotted done</strong>);
    await renderPromise;

    const html = chunks.join('');
    expect(html).toContain('<template q:r="1">');
    expect(html).toContain('Slotted done');
  });

  it('should swap projected Slot children into the content host when resolved later', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    const Slow = component$(() => <>{slow}</>);
    const Boundary = component$(() => (
      <Pending fallback$={() => <p id="ooos-slot-fallback">Waiting slot swap</p>}>
        <Slot />
      </Pending>
    ));
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Boundary>
          <Slow />
        </Boundary>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting slot swap'));
    resolveSlow(<strong id="ooos-slot-resolved">Slotted swapped</strong>);
    const { document } = await renderPromise;

    const contentHost = document.querySelector('[q\\:rp="1"]') as HTMLElement;
    const resolved = document.querySelector('#ooos-slot-resolved') as HTMLElement;
    const fallbackHost = document.querySelector('#ooos-slot-fallback')!
      .parentElement as HTMLElement;
    expect(contentHost.contains(resolved)).toBe(true);
    expect(contentHost.style.display).toBe('contents');
    expect(fallbackHost.style.display).toBe('none');
    expect(contentHost.querySelector('template[q\\:r="1"]')).toBeFalsy();
  });

  it('should preserve scoped styles for projected Slot children when resolved later', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    (globalThis as any).__ooosScopedStyleId = '';

    const StyledSlotContent = component$(() => {
      const scopedStyle = useStylesScoped$(OOOS_SCOPED_STYLE);
      (globalThis as any).__ooosScopedStyleId = scopedStyle.scopeId;
      return (
        <strong id="ooos-scoped-slot" class="ooos-scoped">
          Styled slot
        </strong>
      );
    });
    const Slow = component$(() => <>{slow}</>);
    const Boundary = component$(() => (
      <Pending fallback$={() => <p id="ooos-scoped-fallback">Waiting scoped slot</p>}>
        <Slot />
      </Pending>
    ));
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Boundary>
          <Slow />
        </Boundary>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting scoped slot'));
    resolveSlow(<StyledSlotContent />);
    const { document } = await renderPromise;

    const rawStyleId = (globalThis as any).__ooosScopedStyleId as string;
    const styleId = rawStyleId.substring(2);
    const scopeStyle = getScopedStyles(OOOS_SCOPED_STYLE, styleId);
    const resolved = document.querySelector('#ooos-scoped-slot') as HTMLElement;
    const styleElement = document.querySelector(`style[q\\:style="${styleId}"]`) as HTMLElement;
    expect(rawStyleId).not.toBe('');
    expect(resolved.className).toBe(`${rawStyleId} ooos-scoped`);
    expect(cleanupAttrs(styleElement.outerHTML)).toBe(
      `<style q:style="${styleId}">${scopeStyle}</style>`
    );
    expect(document.head.contains(styleElement)).toBe(true);
    delete (globalThis as any).__ooosScopedStyleId;
  });

  it('should let projected Slot QRLs capture root-owned state when resolved later', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    (globalThis as any).__ooosUnitProjectedSlotValue = 0;

    const Boundary = component$(() => (
      <Pending fallback$={() => <p>Waiting projected QRL</p>}>
        <Slot />
      </Pending>
    ));
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <main>
          <span id="ooos-unit-projected-slot-count">{count.value}</span>
          <Boundary>
            {slow}
            <button
              id="ooos-unit-projected-slot-button"
              onClick$={() => {
                count.value += 1;
                (globalThis as any).__ooosUnitProjectedSlotValue = count.value;
              }}
            >
              Touch projected slot
            </button>
          </Boundary>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting projected QRL'));
      resolveSlow(<span id="ooos-unit-projected-slot-ready">Projected ready</span>);
      const { document, container } = await renderPromise;
      expect(chunks.join('')).toContain('type="qwik/vnode" q:patch');

      await trigger(container.element, '#ooos-unit-projected-slot-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitProjectedSlotValue).toBe(1);
      expect(document.querySelector('#ooos-unit-projected-slot-count')?.textContent).toBe('1');
    } finally {
      resolveSlow(<span id="ooos-unit-projected-slot-ready">Projected ready</span>);
      await renderPromise;
      delete (globalThis as any).__ooosUnitProjectedSlotValue;
    }
  });

  it('should process vnode patches on resume when qO already swapped content', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    (globalThis as any).__ooosUnitResumeAfterQOValue = 0;

    const Boundary = component$(() => (
      <Pending fallback$={() => <p>Waiting resume after qO</p>}>
        <Slot />
      </Pending>
    ));
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <main>
          <span id="ooos-unit-resume-after-qo-count">{count.value}</span>
          <Boundary>
            {slow}
            <button
              id="ooos-unit-resume-after-qo-button"
              onClick$={() => {
                count.value += 1;
                (globalThis as any).__ooosUnitResumeAfterQOValue = count.value;
              }}
            >
              Touch resume after qO
            </button>
          </Boundary>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks, { resume: false });

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting resume after qO'));
      resolveSlow(<span id="ooos-unit-resume-after-qo-ready">Resume after qO ready</span>);
      const { document } = await renderPromise;

      expect(chunks.join('')).toContain('type="qwik/vnode" q:patch');
      emulateExecutionOfQwikFuncs(document);
      executeOutOfOrderScriptsWithoutVNodeProcessing(document);
      emulateExecutionOfBackpatch(document);
      expect(document.querySelector('#ooos-unit-resume-after-qo-ready')).not.toBeNull();

      const container = getDomContainer(document.querySelector('[q\\:container]')!);
      await trigger(container.element, '#ooos-unit-resume-after-qo-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitResumeAfterQOValue).toBe(1);
      expect(document.querySelector('#ooos-unit-resume-after-qo-count')?.textContent).toBe('1');
    } finally {
      resolveSlow(<span id="ooos-unit-resume-after-qo-ready">Resume after qO ready</span>);
      await renderPromise;
      delete (globalThis as any).__ooosUnitResumeAfterQOValue;
    }
  });

  it('should keep hoisted loop event params on their own buttons in resolved segments', async () => {
    (globalThis as any).__ooosUnitLoopNavValue = 0;
    (globalThis as any).__ooosUnitLoopItemValue = '';
    (globalThis as any).__ooosUnitLoopRequests = [];
    (globalThis as any).__ooosUnitLoopResolvers = [];

    type Story = { id: string; label: string };
    const storiesForPage = (page: number): Story[] =>
      Array.from({ length: 30 }, (_, index) => ({
        id: `${page}-${index}`,
        label: `Story ${page}-${index}`,
      }));
    const resolveNextPage = async (page: number) => {
      await vi.waitFor(() =>
        expect((globalThis as any).__ooosUnitLoopResolvers.length).toBeGreaterThan(0)
      );
      const resolve = (globalThis as any).__ooosUnitLoopResolvers.shift() as (
        value: Story[]
      ) => void;
      resolve(storiesForPage(page));
    };

    const Stories = component$(
      ({ stories, 'bind:page': page }: { stories?: Story[]; 'bind:page': { value: number } }) => (
        <>
          <button
            id="ooos-unit-loop-next"
            onClick$={() => {
              page.value += 1;
              (globalThis as any).__ooosUnitLoopNavValue = page.value;
            }}
          >
            Next
          </button>
          <ul>
            {stories?.map((story) => (
              <button
                id={`ooos-unit-loop-item-${story.id}`}
                onClick$={() => {
                  (globalThis as any).__ooosUnitLoopItemValue = story.id;
                }}
              >
                {story.label}
              </button>
            ))}
          </ul>
        </>
      )
    );
    const App = component$(() => {
      const page = useSignal(0);
      const stories = useComputed$<Story[]>(async ({ track }) => {
        const pageNum = track(page);
        (globalThis as any).__ooosUnitLoopRequests.push(pageNum);
        return new Promise<Story[]>((resolve) => {
          (globalThis as any).__ooosUnitLoopResolvers.push(resolve);
        });
      });
      return (
        <main>
          <span id="ooos-unit-loop-page">{page.value}</span>
          <Pending fallback$={() => <p>Waiting loop params</p>}>
            <Stories stories={stories.value} bind:page={page} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks, { debug });

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting loop params'));
      await resolveNextPage(0);
      const { document, container } = await renderPromise;

      expect(chunks.join('')).toContain('type="qwik/vnode" q:patch');
      const segmentStateScript = document.querySelector('script[type="qwik/state"][q\\:patch]');
      const [rootStart, segmentRoots] = parseStateScript(segmentStateScript!) as [
        number,
        unknown[],
      ];
      for (let i = 0; i < segmentRoots.length; i += 2) {
        expect([segmentRoots[i], segmentRoots[i + 1]]).not.toEqual([
          TypeIds.RootRef,
          rootStart + i / 2,
        ]);
      }

      await trigger(container.element, '#ooos-unit-loop-item-0-1', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitLoopItemValue).toBe('0-1');

      await trigger(container.element, '#ooos-unit-loop-next', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitLoopNavValue).toBe(1);
      await vi.waitFor(() => expect((globalThis as any).__ooosUnitLoopRequests).toEqual([0, 1]));
      expect(document.querySelector('#ooos-unit-loop-page')?.textContent).toBe('1');
    } finally {
      const resolvers = (globalThis as any).__ooosUnitLoopResolvers;
      for (let i = 0; i < resolvers.length; i++) {
        resolvers[i](storiesForPage(-1));
      }
      await renderPromise;
      delete (globalThis as any).__ooosUnitLoopNavValue;
      delete (globalThis as any).__ooosUnitLoopItemValue;
      delete (globalThis as any).__ooosUnitLoopRequests;
      delete (globalThis as any).__ooosUnitLoopResolvers;
    }
  });

  it('should let resolved segment QRLs capture root-owned state', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    (globalThis as any).__ooosUnitSharedShellValue = 0;
    (globalThis as any).__ooosUnitSharedResolvedValue = 0;

    const Slow = component$((props: { count: any }) => (
      <>
        {slow}
        <button
          id="ooos-unit-shared-resolved-button"
          onClick$={() => {
            props.count.value += 1;
            (globalThis as any).__ooosUnitSharedResolvedValue = props.count.value;
          }}
        >
          Touch resolved shared
        </button>
      </>
    ));
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <main>
          <button
            id="ooos-unit-shared-shell-button"
            onClick$={() => {
              count.value += 1;
              (globalThis as any).__ooosUnitSharedShellValue = count.value;
            }}
          >
            Touch shell shared
          </button>
          <span id="ooos-unit-shared-count">{count.value}</span>
          <Pending fallback$={() => <p>Waiting shared</p>}>
            <Slow count={count} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting shared'));
      resolveSlow(<span id="ooos-unit-shared-ready">Ready shared</span>);
      const { document, container } = await renderPromise;

      const segmentStateScript = document.querySelector('script[type="qwik/state"][q\\:patch]');
      expect(segmentStateScript).not.toBeNull();
      expect(segmentStateScript?.hasAttribute('q:s')).toBe(false);
      expect(segmentStateScript?.getAttribute('q:r')).toBe('1');
      expect(segmentStateScript?.hasAttribute('q:fx')).toBe(false);
      expect(document.querySelector('#ooos-unit-shared-resolved-button')).not.toBeNull();

      await trigger(container.element, '#ooos-unit-shared-shell-button', 'click');
      expect((globalThis as any).__ooosUnitSharedShellValue).toBe(1);
    } finally {
      delete (globalThis as any).__ooosUnitSharedShellValue;
      delete (globalThis as any).__ooosUnitSharedResolvedValue;
    }
  });

  it('should keep shell vnode ids when a resolved segment references shell state', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });

    const ShellReader = component$((props: { state: { url: string } }) => {
      const url = props.state.url;
      const missing = url === '/' ? undefined : url;
      return (
        <button
          id="ooos-shell-capture"
          onClick$={() => {
            (globalThis as any).__ooosShellCapture = [props.state.url, missing];
          }}
        >
          {url}
        </button>
      );
    });
    const SegmentReader = component$((props: { other: SignalType<string> }) => {
      const other = props.other.value;
      return <span id="ooos-shell-other">{other}</span>;
    });
    const Slide = component$((props: { other: SignalType<string> }) => (
      <>
        {slow}
        <b id="ooos-segment-other">{props.other.value}</b>
      </>
    ));
    const App = component$(() => {
      const state = useStore({ url: '/' });
      const other = useSignal('other');
      return (
        <main>
          <ShellReader state={state} />
          <SegmentReader other={other} />
          <button id="ooos-update-other" onClick$={() => (other.value = 'updated')}>
            Update
          </button>
          <Pending fallback$={() => <p>Waiting shell vnode ids</p>}>
            <Slide other={other} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting shell vnode ids'));
    resolveSlow(<span>Ready shell vnode ids</span>);
    const { document, container } = await renderPromise;

    const getVNodeIds = (selector: string) =>
      Array.from(document.querySelectorAll(selector)).flatMap((script) =>
        getVNodeAttrValues(script.textContent!, VNodeDataChar.ID_CHAR)
      );
    const shellIds = getVNodeIds('script[type="qwik/vnode"]:not([q\\:patch]):not([q\\:r])');
    const patchIds = getVNodeIds('script[type="qwik/vnode"][q\\:patch]');
    expect(shellIds).toEqual(expect.arrayContaining(patchIds));
    try {
      await trigger(container.element, '#ooos-shell-capture', 'click');
      expect((globalThis as any).__ooosShellCapture).toEqual(['/', undefined]);
      await trigger(container.element, '#ooos-update-other', 'click');
      await waitForDrain(container);
      expect(document.querySelector('#ooos-shell-other')?.textContent).toBe('updated');
      expect(document.querySelector('#ooos-segment-other')?.textContent).toBe('updated');
    } finally {
      delete (globalThis as any).__ooosShellCapture;
    }
  });

  it('should merge resolved segment effects for root-owned stores', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    (globalThis as any).__ooosUnitStoreShellValue = 0;
    (globalThis as any).__ooosUnitStoreResolvedValue = 0;

    const Slow = component$((props: { state: { nested: { count: number } } }) => (
      <>
        {slow}
        <button
          id="ooos-unit-store-resolved-button"
          onClick$={() => {
            props.state.nested.count += 1;
            (globalThis as any).__ooosUnitStoreResolvedValue = props.state.nested.count;
          }}
        >
          Touch resolved store
        </button>
        <span id="ooos-unit-store-resolved-count">{props.state.nested.count}</span>
      </>
    ));
    const App = component$(() => {
      const state = useStore({ nested: { count: 0 } });
      return (
        <main>
          <button
            id="ooos-unit-store-shell-button"
            onClick$={() => {
              state.nested.count += 1;
              (globalThis as any).__ooosUnitStoreShellValue = state.nested.count;
            }}
          >
            Touch shell store
          </button>
          <span id="ooos-unit-store-shell-count">{state.nested.count}</span>
          <Pending fallback$={() => <p>Waiting store</p>}>
            <Slow state={state} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting store'));
      resolveSlow(<span id="ooos-unit-store-ready">Ready store</span>);
      const { document, container } = await renderPromise;

      const segmentStateScript = document.querySelector('script[type="qwik/state"][q\\:patch]');
      expect(segmentStateScript?.getAttribute('q:r')).toBe('1');
      expect(segmentStateScript?.hasAttribute('q:fx')).toBe(false);
      expect(parseStateScript(segmentStateScript!)[3]).toBeDefined();
      expect(segmentStateScript?.hasAttribute('q:s')).toBe(false);
      expect(document.querySelector('#ooos-unit-store-resolved-button')).not.toBeNull();

      await trigger(container.element, '#ooos-unit-store-shell-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitStoreShellValue).toBe(1);
      expect(document.querySelector('#ooos-unit-store-shell-count')?.textContent).toBe('1');
      expect(document.querySelector('#ooos-unit-store-resolved-count')?.textContent).toBe('1');
    } finally {
      delete (globalThis as any).__ooosUnitStoreShellValue;
      delete (globalThis as any).__ooosUnitStoreResolvedValue;
    }
  });

  it('should not report an error when a resolved segment attribute reads a root-owned store through a computed', async () => {
    const storeContext = createContextId<{ count: number }>('ooos-unit-computed-attr');
    const Slow = component$(() => {
      const store = useContext(storeContext);
      const text = useComputed$(async () => {
        await delay(10);
        return 'Ready computed attr';
      });
      const href = useComputed$(() => `/item/${store.count}/`);
      return (
        <a id="ooos-unit-computed-attr" href={href.value}>
          {text.value}
        </a>
      );
    });
    const App = component$(() => {
      const store = useStore({ count: 1 });
      useContextProvider(storeContext, store);
      return (
        <>
          <button id="ooos-unit-computed-attr-button" onClick$={() => store.count++}></button>
          <Pending fallback$={() => <p>Waiting computed attr</p>}>
            <Slow />
          </Pending>
        </>
      );
    });
    const handleErrorSpy = vi
      .spyOn(_DomContainer.prototype, 'handleError')
      .mockImplementation(() => {});

    try {
      const { document, container } = await ssrRenderPendingStream(<App />, []);
      await waitForDrain(container);

      const link = document.querySelector('#ooos-unit-computed-attr')!;
      expect(handleErrorSpy).not.toHaveBeenCalled();
      expect(link.getAttribute('href')).toBe('/item/1/');
      expect(link.textContent).toBe('Ready computed attr');

      await trigger(container.element, '#ooos-unit-computed-attr-button', 'click');
      await waitForDrain(container);
      expect(handleErrorSpy).not.toHaveBeenCalled();
      expect(link.getAttribute('href')).toBe('/item/2/');

      await trigger(container.element, '#ooos-unit-computed-attr-button', 'click');
      await waitForDrain(container);
      expect(handleErrorSpy).not.toHaveBeenCalled();
      expect(link.getAttribute('href')).toBe('/item/3/');
    } finally {
      handleErrorSpy.mockRestore();
    }
  });

  it('should share a root-owned store across multiple resolved segments', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    (globalThis as any).__ooosUnitSharedStoreFirstValue = 0;

    const First = component$((props: { shared: { count: number } }) => (
      <>
        {first}
        <button
          id="ooos-unit-shared-store-first-button"
          onClick$={() => {
            props.shared.count += 1;
            (globalThis as any).__ooosUnitSharedStoreFirstValue = props.shared.count;
          }}
        >
          Touch first shared store
        </button>
        <span id="ooos-unit-shared-store-first-count">{props.shared.count}</span>
      </>
    ));
    const Second = component$((props: { shared: { count: number } }) => (
      <>
        {second}
        <span id="ooos-unit-shared-store-second-count">{props.shared.count}</span>
      </>
    ));
    const App = component$(() => {
      const shared = useStore({ count: 0 });
      return (
        <main>
          <button
            id="ooos-unit-shared-store-shell-button"
            onClick$={() => {
              shared.count += 1;
            }}
          >
            Touch shell shared store
          </button>
          <span id="ooos-unit-shared-store-shell-count">{shared.count}</span>
          <Pending fallback$={() => <p>Waiting first shared store</p>}>
            <First shared={shared} />
          </Pending>
          <Pending fallback$={() => <p>Waiting second shared store</p>}>
            <Second shared={shared} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting first shared store'));
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting second shared store'));
      resolveFirst(<span id="ooos-unit-shared-store-first-ready">First ready</span>);
      resolveSecond(<span id="ooos-unit-shared-store-second-ready">Second ready</span>);
      const { document, container } = await renderPromise;

      const segmentStateScripts = document.querySelectorAll(
        'script[type="qwik/state"][q\\:patch][q\\:r]'
      );
      expect(segmentStateScripts.length).toBe(2);
      for (let i = 0; i < segmentStateScripts.length; i++) {
        const script = segmentStateScripts[i];
        expect(script.hasAttribute('q:fx')).toBe(false);
        expect(parseStateScript(script)[3]).toBeDefined();
      }
      expect(document.querySelector('#ooos-unit-shared-store-first-button')).not.toBeNull();
      expect(document.querySelector('#ooos-unit-shared-store-second-count')).not.toBeNull();

      await trigger(container.element, '#ooos-unit-shared-store-first-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitSharedStoreFirstValue).toBe(1);
      expect(document.querySelector('#ooos-unit-shared-store-shell-count')?.textContent).toBe('1');
      expect(document.querySelector('#ooos-unit-shared-store-first-count')?.textContent).toBe('1');
      expect(document.querySelector('#ooos-unit-shared-store-second-count')?.textContent).toBe('1');
    } finally {
      delete (globalThis as any).__ooosUnitSharedStoreFirstValue;
    }
  });

  it('should share a store used only by multiple resolved segments', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    (globalThis as any).__ooosUnitCrossStoreFirstValue = 0;

    const First = component$((props: { shared: { count: number } }) => (
      <>
        {first}
        <button
          id="ooos-unit-cross-store-first-button"
          onClick$={() => {
            props.shared.count += 1;
            (globalThis as any).__ooosUnitCrossStoreFirstValue = props.shared.count;
          }}
        >
          Touch first cross store
        </button>
        <span id="ooos-unit-cross-store-first-count">{props.shared.count}</span>
      </>
    ));
    const Second = component$((props: { shared: { count: number } }) => (
      <>
        {second}
        <span id="ooos-unit-cross-store-second-count">{props.shared.count}</span>
      </>
    ));
    const App = component$(() => {
      const shared = useStore({ count: 0 });
      return (
        <main>
          <h1>Shell does not read the cross store</h1>
          <Pending fallback$={() => <p>Waiting first cross store</p>}>
            <First shared={shared} />
          </Pending>
          <Pending fallback$={() => <p>Waiting second cross store</p>}>
            <Second shared={shared} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting first cross store'));
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting second cross store'));
      resolveFirst(<span id="ooos-unit-cross-store-first-ready">First ready</span>);
      resolveSecond(<span id="ooos-unit-cross-store-second-ready">Second ready</span>);
      const { document, container } = await renderPromise;

      const segmentStateScripts = document.querySelectorAll('script[type="qwik/state"][q\\:patch]');
      expect(segmentStateScripts.length).toBeGreaterThan(0);
      for (let i = 0; i < segmentStateScripts.length; i++) {
        const script = segmentStateScripts[i];
        expect(script.hasAttribute('q:s')).toBe(false);
      }
      expect(document.querySelector('#ooos-unit-cross-store-first-button')).not.toBeNull();
      expect(document.querySelector('#ooos-unit-cross-store-second-count')).not.toBeNull();

      expect(document.querySelector('#ooos-unit-cross-store-first-count')?.textContent).toBe('0');
      expect(document.querySelector('#ooos-unit-cross-store-second-count')?.textContent).toBe('0');

      await trigger(container.element, '#ooos-unit-cross-store-first-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitCrossStoreFirstValue).toBe(1);
      expect(document.querySelector('#ooos-unit-cross-store-first-count')?.textContent).toBe('1');
      expect(document.querySelector('#ooos-unit-cross-store-second-count')?.textContent).toBe('1');
    } finally {
      delete (globalThis as any).__ooosUnitCrossStoreFirstValue;
    }
  });

  it('should share a signal used only by multiple resolved segments', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    (globalThis as any).__ooosUnitCrossSignalSecondValue = 0;

    const First = component$((props: { count: { value: number } }) => (
      <>
        {first}
        <span id="ooos-unit-cross-signal-first-count">{props.count.value}</span>
      </>
    ));
    const Second = component$((props: { count: { value: number } }) => (
      <>
        {second}
        <button
          id="ooos-unit-cross-signal-second-button"
          onClick$={() => {
            props.count.value += 1;
            (globalThis as any).__ooosUnitCrossSignalSecondValue = props.count.value;
          }}
        >
          Touch second cross signal
        </button>
      </>
    ));
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <main>
          <h1>Shell does not read the cross signal</h1>
          <Pending fallback$={() => <p>Waiting first cross signal</p>}>
            <First count={count} />
          </Pending>
          <Pending fallback$={() => <p>Waiting second cross signal</p>}>
            <Second count={count} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting first cross signal'));
      await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting second cross signal'));
      resolveFirst(<span id="ooos-unit-cross-signal-first-ready">First ready</span>);
      await vi.waitFor(() => expect(chunks.join('')).toContain('First ready'));
      expect(chunks.join('')).not.toContain('Second ready');
      resolveSecond(<span id="ooos-unit-cross-signal-second-ready">Second ready</span>);
      const { document, container } = await renderPromise;

      expect(
        document.querySelector('script[type="qwik/vnode"][q\\:patch][q\\:r="1"]')
      ).not.toBeNull();
      expect(
        document.querySelector('script[type="qwik/state"][q\\:patch][q\\:r="2"]')
      ).not.toBeNull();
      expect(document.querySelector('#ooos-unit-cross-signal-first-count')?.textContent).toBe('0');
      expect(document.querySelector('#ooos-unit-cross-signal-second-button')).not.toBeNull();

      await trigger(container.element, '#ooos-unit-cross-signal-second-button', 'click');
      await waitForDrain(container);
      expect((globalThis as any).__ooosUnitCrossSignalSecondValue).toBe(1);
      await vi.waitFor(() =>
        expect(document.querySelector('#ooos-unit-cross-signal-first-count')?.textContent).toBe('1')
      );
    } finally {
      delete (globalThis as any).__ooosUnitCrossSignalSecondValue;
    }
  });

  it('should resume a patched segment whose vnode data is walked again before resume', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    const First = component$((props: { count: { value: number } }) => {
      const clicks = useSignal(0);
      return (
        <>
          {first}
          <span id="later-container-first-count">{props.count.value}</span>
          <button id="later-container-first-button" onClick$={() => clicks.value++}>
            {clicks.value}
          </button>
        </>
      );
    });
    const Second = component$((props: { count: { value: number } }) => (
      <button id="later-container-second-button" onClick$={() => (props.count.value += 1)}>
        {second}
      </button>
    ));
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <main>
          <Pending fallback$={() => <p>Waiting first</p>}>
            <First count={count} />
          </Pending>
          <Pending fallback$={() => <p>Waiting second</p>}>
            <Second count={count} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    // Before resume, so no vnode is built until the walk below is done.
    const startLaterContainer = (document: Document) => {
      // the second segment subscribes the first one's count, so the first segment gets a patch
      expect(
        document.querySelector('script[type="qwik/vnode"][q\\:patch][q\\:r="1"]')
      ).not.toBeNull();
      // another container makes the document walk visit the first one's segments and patches again
      document.body.insertAdjacentHTML('beforeend', '<div q:container="paused"></div>');
      processVNodeData(document);
    };

    const renderPromise = ssrRenderPendingStream(<App />, chunks, {
      onBeforeResume: startLaterContainer,
    });
    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting second'));
    resolveFirst(<span>First ready</span>);
    await vi.waitFor(() => expect(chunks.join('')).toContain('First ready'));
    resolveSecond('Second ready');
    const { document, container } = await renderPromise;
    await whenVNodeDataReady(document, () => undefined);

    // the first segment's own elements come from its script, the count from the patch
    await trigger(container.element, '#later-container-first-button', 'click');
    await waitForDrain(container);
    await vi.waitFor(() =>
      expect(document.querySelector('#later-container-first-button')?.textContent).toBe('1')
    );
    await trigger(container.element, '#later-container-second-button', 'click');
    await waitForDrain(container);
    await vi.waitFor(() =>
      expect(document.querySelector('#later-container-first-count')?.textContent).toBe('1')
    );
  });

  it.each(['child', 'inline'])(
    'should resume late %s subscriptions when segments share an async signal',
    async (variant) => {
      let resolveData!: (value: string) => void;
      const dataPromise = new Promise<string>((resolve) => {
        resolveData = resolve;
      });
      const Count = component$((props: { count: SignalType<number> }) => (
        <span id="shared-async-count">{props.count.value}</span>
      ));
      const Reader = component$(
        (props: { data: { value: string }; count?: SignalType<number> }) => (
          <p>
            {props.data.value}
            {props.count &&
              (variant === 'child' ? (
                <Count count={props.count} />
              ) : (
                <span id="shared-async-count">{props.count.value}</span>
              ))}
          </p>
        )
      );
      const App = component$(() => {
        const count = useSignal(0);
        const data = useComputed$(() => dataPromise);
        return (
          <main>
            <button id="shared-async-increment" onClick$={() => count.value++}>
              {count.value}
            </button>
            <Pending fallback$={() => <p>Waiting first</p>}>
              <Reader data={data} />
            </Pending>
            <Pending fallback$={() => <p>Waiting second</p>}>
              <Reader data={data} count={count} />
            </Pending>
          </main>
        );
      });
      const chunks: string[] = [];
      const renderPromise = ssrRenderPendingStream(<App />, chunks);

      try {
        await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
        resolveData('data');
        const { document, container } = await renderPromise;
        expect(document.querySelector('#shared-async-count')?.textContent).toBe('0');

        await trigger(container.element, '#shared-async-increment', 'click');
        await trigger(container.element, '#shared-async-increment', 'click');
        await waitForDrain(container);
        expect(document.querySelector('#shared-async-increment')?.textContent).toBe('2');
        expect(document.querySelector('#shared-async-count')?.textContent).toBe('2');
      } finally {
        resolveData('data');
        await renderPromise;
      }
    }
  );

  it.each(['pending', 'error'] as const)(
    'resumes late %s subscriptions to shell state',
    async (channel) => {
      let release!: (value: JSXOutput) => void;
      const gate = new Promise<JSXOutput>((resolve) => {
        release = resolve;
      });
      const Status = component$((props: { data: AsyncSignal<number> }) => (
        <span id="late-status">
          {channel === 'pending'
            ? String(props.data.pending)
            : (props.data.error?.message ?? 'none')}
        </span>
      ));
      const App = component$(() => {
        const data = useComputed$(() => 0) as AsyncSignal<number>;
        return (
          <main>
            <button
              id="capture-status"
              onClick$={() => {
                (globalThis as any).__pendingStatusSignal = data;
              }}
            >
              Capture
            </button>
            <Pending fallback$={() => <p>Waiting status</p>}>
              {gate}
              <Status data={data} />
            </Pending>
          </main>
        );
      });
      const chunks: string[] = [];
      const rendering = ssrRenderPendingStream(<App />, chunks);
      try {
        await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
        release(<span>Released status</span>);
        const { document, container } = await rendering;
        expect(document.querySelector('#late-status')?.textContent).toBe(
          channel === 'pending' ? 'false' : 'none'
        );
        await trigger(container.element, '#capture-status', 'click');
        const signal = (globalThis as any).__pendingStatusSignal;
        if (channel === 'pending') {
          signal.untrackedPending = true;
        } else {
          signal.untrackedError = new Error('late error');
        }
        await waitForDrain(container);
        expect(document.querySelector('#late-status')?.textContent).toBe(
          channel === 'pending' ? 'true' : 'late error'
        );
      } finally {
        release(null);
        await rendering;
        delete (globalThis as any).__pendingStatusSignal;
      }
    }
  );

  it('renders a static column width without writing it to late segment state', async () => {
    let release!: (value: JSXOutput) => void;
    const gate = new Promise<JSXOutput>((resolve) => {
      release = resolve;
    });
    const Table = component$(() => {
      const columns = [{ width: '37ch', render: () => 'Name' }];
      return (
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th style={column.width ? { width: column.width } : undefined}>
                  {column.render()}
                </th>
              ))}
            </tr>
          </thead>
        </table>
      );
    });
    const chunks: string[] = [];
    const rendering = ssrRenderPendingStream(
      <Pending fallback$={() => <p>Loading</p>}>{gate}</Pending>,
      chunks
    );
    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
      release(<Table />);
      const { document } = await rendering;
      expect(document.querySelector('th')?.getAttribute('style')).toContain('37ch');
      const patch = document.querySelector('script[type="qwik/state"][q\\:patch]');
      expect(patch?.textContent ?? '').not.toContain('37ch');
    } finally {
      release(null);
      await rendering;
    }
  });

  it('tracks a root-owned computed first read by a late segment', async () => {
    let release!: (value: JSXOutput) => void;
    const gate = new Promise<JSXOutput>((resolve) => {
      release = resolve;
    });
    const Reader = component$((props: { value: SignalType<number> }) => (
      <span id="late-computed">{props.value.value}</span>
    ));
    const TaskReader = component$((props: { count: SignalType<number> }) => {
      const observed = useSignal(0);
      useTask$(({ track }) => {
        observed.value = track(() => props.count.value);
      });
      return <span id="late-task">{observed.value}</span>;
    });
    const App = component$(() => {
      const count = useSignal(0);
      const doubled = useComputed$(() => count.value * 2);
      return (
        <main>
          <button id="late-computed-increment" onClick$={() => count.value++}>
            {count.value}
          </button>
          <Pending fallback$={() => <p>Waiting computed</p>}>
            {gate}
            <Reader value={doubled} />
            <TaskReader count={count} />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];
    const rendering = ssrRenderPendingStream(<App />, chunks);
    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
      release(<span>Released computed</span>);
      const { document, container } = await rendering;
      await trigger(container.element, '#late-computed-increment', 'click');
      await waitForDrain(container);
      expect(document.querySelector('#late-computed')?.textContent).toBe('2');
      expect(document.querySelector('#late-task')?.textContent).toBe('1');
    } finally {
      release(null);
      await rendering;
    }
  });

  it('renders a late segment that reads a root-owned async computed still loading', async () => {
    const Reader = component$((props: { value: SignalType<string> }) => (
      <span id="late-async-computed">{props.value.value}</span>
    ));
    const App = component$(() => {
      const loaded = useComputed$(async ({ abortSignal }) => {
        await delay(10);
        return abortSignal.aborted ? 'aborted' : 'loaded';
      });
      return (
        <main>
          <Pending fallback$={() => <p>Waiting async computed</p>}>
            <Reader value={loaded} />
          </Pending>
        </main>
      );
    });
    const { document } = await ssrRenderPendingStream(<App />, []);
    expect(document.querySelector('#late-async-computed')?.textContent).toBe('loaded');
  });

  it('keeps a root-owned async computed running for a late segment when another segment fails', async () => {
    const Reader = component$((props: { value: SignalType<string> }) => (
      <span>{props.value.value}</span>
    ));
    const App = component$(() => {
      const loaded = useComputed$(async ({ abortSignal }) => {
        await delay(30);
        (globalThis as any).__computedWasAborted = abortSignal.aborted;
        return 'loaded';
      });
      return (
        <main>
          <Pending>{delay(5).then(() => Promise.reject(new Error('segment failed')))}</Pending>
          <Pending>
            <Reader value={loaded} />
          </Pending>
        </main>
      );
    });
    try {
      await expect(ssrRenderPendingStream(<App />, [])).rejects.toThrow('segment failed');
      expect((globalThis as any).__computedWasAborted).toBe(false);
    } finally {
      delete (globalThis as any).__computedWasAborted;
    }
  });

  it('should resume a segment that receives a signal holding undefined', async () => {
    let resolveData!: (value: string) => void;
    const dataPromise = new Promise<string>((resolve) => {
      resolveData = resolve;
    });
    const Reader = component$(
      (props: { data: { value: string }; extra?: { value: number | undefined }; id: string }) => (
        <p id={props.id}>
          {props.data.value}:{String(props.extra?.value ?? 'none')}
        </p>
      )
    );
    const App = component$(() => {
      const count = useSignal(0);
      const extra = useSignal<number | undefined>(undefined);
      const data = useComputed$(() => dataPromise);
      return (
        <main>
          <button
            id="ooos-undefined-signal-button"
            onClick$={() => (extra.value = count.value += 1)}
          >
            {count.value}
          </button>
          <Pending fallback$={() => <p>Waiting first</p>}>
            <Reader data={data} id="ooos-undefined-signal-first" />
          </Pending>
          <Pending fallback$={() => <p>Waiting second</p>}>
            <Reader data={data} extra={extra} id="ooos-undefined-signal-second" />
          </Pending>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);
    await vi.waitFor(() => expect(chunks.join('')).toContain('Waiting second'));
    await delay(50);
    resolveData('loaded');
    const { document, container } = await renderPromise;
    // Each state patch must continue where the previous one ended, and reference only roots it sent.
    const rootState = parseStateScript(
      document.querySelector('script[type="qwik/state"]:not([q\\:patch])')!
    ) as unknown[];
    let rootCount = rootState.length / 2;
    const patchScripts = document.querySelectorAll('script[type="qwik/state"][q\\:patch]');
    const segmentIds = Array.from(patchScripts, (script) => script.getAttribute('q:r'));
    expect(new Set(segmentIds).size).toBe(patchScripts.length);
    for (let i = 0; i < patchScripts.length; i++) {
      const [rootStart, roots, , subscriptionPatchRootId] = parseStateScript(patchScripts[i]) as [
        number,
        unknown[],
        unknown,
        number | undefined,
      ];
      expect(rootStart).toBe(rootCount);
      rootCount += roots.length / 2;
      if (typeof subscriptionPatchRootId === 'number') {
        expect(subscriptionPatchRootId).toBeLessThan(rootCount);
      }
    }
    expect(document.querySelector('#ooos-undefined-signal-second')?.textContent).toBe(
      'loaded:none'
    );

    await trigger(container.element, '#ooos-undefined-signal-button', 'click');
    await waitForDrain(container);
    await vi.waitFor(() =>
      expect(document.querySelector('#ooos-undefined-signal-second')?.textContent).toBe('loaded:1')
    );
  });

  it('should coordinate out-of-order segments inside reverse Reveal', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    const First = component$(() => <>{first}</>);
    const Second = component$(() => <>{second}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Reveal order="reverse">
          <Pending fallback$={() => <p>First reverse fallback</p>}>
            <First />
          </Pending>
          <Pending fallback$={() => <p>Second reverse fallback</p>}>
            <Second />
          </Pending>
        </Reveal>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('First reverse fallback'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('Second reverse fallback'));

    resolveFirst(<p>First reverse done</p>);
    await delay(40);
    const firstReadyHtml = chunks.join('');
    expect(firstReadyHtml).toContain('qO(1)');
    expect(firstReadyHtml).toContain('qO.g(1,2,"r")');
    const firstReadyDocument = runOutOfOrderScripts(firstReadyHtml);
    expect(getParagraphHost(firstReadyDocument, 'First reverse done').style.display).toBe('none');

    resolveSecond(<p>Second reverse done</p>);
    const { document } = await renderPromise;

    expect(getParagraphHost(document, 'First reverse done').style.display).toBe('contents');
    expect(getParagraphHost(document, 'Second reverse done').style.display).toBe('contents');
    expect(getParagraphHost(document, 'First reverse fallback').style.display).toBe('none');
    expect(getParagraphHost(document, 'Second reverse fallback').style.display).toBe('none');
  });

  it('should coordinate out-of-order segments inside together Reveal', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    const First = component$(() => <>{first}</>);
    const Second = component$(() => <>{second}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Reveal order="together">
          <Pending fallback$={() => <p>First together fallback</p>}>
            <First />
          </Pending>
          <Pending fallback$={() => <p>Second together fallback</p>}>
            <Second />
          </Pending>
        </Reveal>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('First together fallback'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('Second together fallback'));

    resolveFirst(<p>First together done</p>);
    await delay(40);
    const firstReadyHtml = chunks.join('');
    expect(firstReadyHtml).toContain('qO(1)');
    expect(firstReadyHtml).toContain('qO.g(1,2,"t")');
    const firstReadyDocument = runOutOfOrderScripts(firstReadyHtml);
    expect(getParagraphHost(firstReadyDocument, 'First together done').style.display).toBe('none');

    resolveSecond(<p>Second together done</p>);
    const { document } = await renderPromise;

    expect(getParagraphHost(document, 'First together done').style.display).toBe('contents');
    expect(getParagraphHost(document, 'Second together done').style.display).toBe('contents');
    expect(getParagraphHost(document, 'First together fallback').style.display).toBe('none');
    expect(getParagraphHost(document, 'Second together fallback').style.display).toBe('none');
  });

  it('should coordinate out-of-order segments inside sequential collapsed Reveal', async () => {
    let resolveFirst!: (value: JSXOutput) => void;
    let resolveSecond!: (value: JSXOutput) => void;
    const first = new Promise<JSXOutput>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<JSXOutput>((resolve) => {
      resolveSecond = resolve;
    });
    const First = component$(() => <>{first}</>);
    const Second = component$(() => <>{second}</>);
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(
      <main>
        <Reveal order="sequential" collapsed>
          <Pending fallback$={() => <p>First fallback</p>}>
            <First />
          </Pending>
          <Pending fallback$={() => <p>Second fallback</p>}>
            <Second />
          </Pending>
        </Reveal>
        <footer>Footer</footer>
      </main>,
      chunks
    );

    await vi.waitFor(() => expect(chunks.join('')).toContain('First fallback'));
    await vi.waitFor(() => expect(chunks.join('')).toContain('Footer'));
    const shellDocument = createDocument({ html: chunks.join('') });
    const shellFallbackHosts = ['First fallback', 'Second fallback'].map((text) =>
      getParagraphHost(shellDocument, text)
    );
    expect(shellFallbackHosts[0].style.display).toBe('contents');
    expect(shellFallbackHosts[1].style.display).toBe('none');

    resolveSecond(<p>Second done</p>);
    await delay(40);
    const secondReadyHtml = chunks.join('');
    expect(secondReadyHtml).toContain('Second done');
    expect(secondReadyHtml).toContain('qO(2)');
    expect(secondReadyHtml).toContain('qO.g(1,2,"s")');
    expect(secondReadyHtml).toContain('<template q:r="2" q:g="1" q:i="1" q:o="s" q:c');
    expect(secondReadyHtml).not.toContain('q:f=');

    const secondReadyDocument = runOutOfOrderScripts(secondReadyHtml);
    expect(secondReadyDocument.querySelector('main')!.textContent).toContain('First fallback');
    expect(getParagraphHost(secondReadyDocument, 'Second done').style.display).toBe('none');
    expect(getParagraphHost(secondReadyDocument, 'Second fallback').style.display).toBe('none');

    resolveFirst(<p>First done</p>);
    const { document } = await renderPromise;

    const html = chunks.join('');
    expect(html).toContain('qO(1)');
    expect(html).toContain('qO(2)');
    const text = document.querySelector('main')!.textContent!;
    expect(text).toContain('First done');
    expect(text).toContain('Second done');
    expect(getParagraphHost(document, 'First fallback').style.display).toBe('none');
    expect(getParagraphHost(document, 'Second fallback').style.display).toBe('none');
  });

  it('should keep pending fallback state isolated from shell state', async () => {
    let resolveSlow!: (value: JSXOutput) => void;
    const slow = new Promise<JSXOutput>((resolve) => {
      resolveSlow = resolve;
    });
    (globalThis as any).__ooosUnitFallbackClicks = 0;
    (globalThis as any).__ooosUnitShellClicks = 0;
    (globalThis as any).__ooosUnitSlowContent = slow;
    const Slow = component$(() => <>{(globalThis as any).__ooosUnitSlowContent}</>);
    const Fallback = component$(() => {
      const count = useSignal(0);
      return (
        <section id="ooos-unit-fallback">
          <button
            id="ooos-unit-fallback-button"
            onClick$={() => {
              (globalThis as any).__ooosUnitFallbackClicks =
                ((globalThis as any).__ooosUnitFallbackClicks || 0) + 1;
              count.value += 1;
              (globalThis as any).__ooosUnitFallbackValue = count.value;
            }}
          >
            Touch fallback
          </button>
          <span id="ooos-unit-fallback-count">{count.value}</span>
        </section>
      );
    });
    const App = component$(() => {
      const count = useSignal(0);
      const render = useSignal(0);
      return (
        <main>
          <button onClick$={() => render.value++}>Rerender</button>
          <Pending key={render.value} fallback$={() => <Fallback />}>
            <Slow />
          </Pending>
          <button
            id="ooos-unit-shell-button"
            onClick$={() => {
              (globalThis as any).__ooosUnitShellClicks =
                ((globalThis as any).__ooosUnitShellClicks || 0) + 1;
              count.value += 1;
              (globalThis as any).__ooosUnitShellValue = count.value;
            }}
          >
            Touch shell
          </button>
          <span id="ooos-unit-shell-count">{count.value}</span>
        </main>
      );
    });
    const chunks: string[] = [];

    const renderPromise = ssrRenderPendingStream(<App />, chunks);
    const platform = getPlatform();

    try {
      await vi.waitFor(() => expect(chunks.join('')).toContain('ooos-unit-fallback-button'));
      await vi.waitFor(() => expect(chunks.join('')).toContain('ooos-unit-shell-button'));
      await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
      const html = chunks.join('');
      setPlatform(getTestPlatform());
      const document = createDocument({ html });
      emulateExecutionOfQwikFuncs(document);
      emulateExecutionOfBackpatch(document);
      const container = getDomContainer(document.querySelector('[q\\:container]') as HTMLElement);
      expect(document.querySelector('script[type="qwik/state"][q\\:s]') == null).toBe(true);

      await trigger(container.element, '#ooos-unit-fallback-button', 'click');
      expect((globalThis as any).__ooosUnitFallbackClicks).toBe(1);
      expect((globalThis as any).__ooosUnitFallbackValue).toBe(1);
      expect(document.querySelector('#ooos-unit-fallback-count')!.textContent).toBe('1');

      await trigger(container.element, '#ooos-unit-shell-button', 'click');
      expect((globalThis as any).__ooosUnitShellClicks).toBe(1);
      expect((globalThis as any).__ooosUnitShellValue).toBe(1);
      expect(document.querySelector('#ooos-unit-shell-count')!.textContent).toBe('1');
    } finally {
      setPlatform(platform);
      resolveSlow(<section>Done</section>);
      await renderPromise;
      delete (globalThis as any).__ooosUnitSlowContent;
      delete (globalThis as any).__ooosUnitFallbackClicks;
      delete (globalThis as any).__ooosUnitShellClicks;
      delete (globalThis as any).__ooosUnitFallbackValue;
      delete (globalThis as any).__ooosUnitShellValue;
    }
  });
});

describe('ssrRenderToDom: author re-render across a deferred Pending', () => {
  const OOOS_OPT_IN = {
    streaming: { inOrder: { strategy: 'disabled' as const }, outOfOrder: true },
  };
  const IN_ORDER = { streaming: { outOfOrder: false } };
  const mounts = { count: 0 };

  const DeferredRetry = component$<{ attempt: SignalType<number> }>((props) => {
    if (isServerPlatform()) {
      return delay(10).then(() => (
        <button id="retry" onClick$={() => props.attempt.value++}>
          mount 0
        </button>
      )) as unknown as JSXOutput;
    }
    mounts.count++;
    return (
      <button id="retry" onClick$={() => props.attempt.value++}>
        mount {mounts.count}
      </button>
    );
  });

  const DeferOnlyApp = component$(() => {
    const attempt = useSignal(0);
    return (
      <Pending fallback$={() => <span id="skel">loading</span>}>
        <DeferredRetry key={attempt.value} attempt={attempt} />
      </Pending>
    );
  });

  const ShellThenDeferApp = component$(() => {
    const attempt = useSignal(0);
    return (
      <div>
        <h2 id="shell">shell</h2>
        <Pending fallback$={() => <span id="skel">loading</span>}>
          <DeferredRetry key={attempt.value} attempt={attempt} />
        </Pending>
      </div>
    );
  });

  const expectRemount = async (jsx: JSXOutput, opts: object) => {
    mounts.count = 0;
    const { container } = await ssrRenderToDom(jsx, { debug, ...opts });
    const el = container.element;
    expect(el.querySelector('#retry')?.textContent).toContain('mount 0');

    await trigger(el, '#retry', 'click');

    expect(el.querySelector('#retry')?.textContent).toContain('mount 1');
  };

  it('should re-render an author whose only root is the Pending (in-order)', async () => {
    await expectRemount(<DeferOnlyApp />, IN_ORDER);
  });

  // https://github.com/QwikDev/qwik/issues/8876
  it('should re-render an author whose only root is the Pending (out-of-order)', async () => {
    await expectRemount(<DeferOnlyApp />, OOOS_OPT_IN);
  });

  it('should re-render an author with in-order shell content above the Pending (out-of-order)', async () => {
    await expectRemount(<ShellThenDeferApp />, OOOS_OPT_IN);
  });
});

describe('Pending before its SSR segment arrives', () => {
  it.each([true, false])(
    'rerenders its parent before segment delivery (client pending: %s)',
    async (clientPending) => {
      let resolveServer!: (value: JSXOutput) => void;
      let resolveClient!: (value: JSXOutput) => void;
      const server = new Promise<JSXOutput>((resolve) => {
        resolveServer = resolve;
      });
      const client = new Promise<JSXOutput>((resolve) => {
        resolveClient = resolve;
      });
      const clientContent = <p id="before-segment-content">Client ready</p>;
      (globalThis as any).__pendingBeforeSegment = {
        server,
        client: clientPending ? client : clientContent,
        clientStarted: false,
      };
      const Slow = component$(() => {
        const scenario = (globalThis as any).__pendingBeforeSegment;
        if (isServerPlatform()) {
          return <>{scenario.server}</>;
        }
        scenario.clientStarted = true;
        return <>{scenario.client}</>;
      });
      const App = component$(() => {
        const revision = useSignal(0);
        return (
          <main>
            <button id="before-segment-rerender" onClick$={() => revision.value++}>
              Update parent
            </button>
            {revision.value > 0 && <b id="before-segment-updated">Parent rerendered</b>}
            <Pending
              delay={revision.value}
              fallback$={() => <p id="before-segment-fallback">Waiting</p>}
            >
              <Slow />
            </Pending>
            <footer>Shell ready</footer>
          </main>
        );
      });
      const chunks: string[] = [];
      const renderPromise = ssrRenderPendingStream(<App />, chunks);
      const platform = getPlatform();
      try {
        await vi.waitFor(() => expect(chunks.join('')).toContain('type="qwik/state"'));
        expect(chunks.join('')).not.toContain('qO(1)');
        setPlatform(getTestPlatform());
        const document = createDocument({ html: chunks.join('') });
        emulateExecutionOfQwikFuncs(document);
        emulateExecutionOfBackpatch(document);
        const container = getDomContainer(document.querySelector('[q\\:container]') as HTMLElement);
        await whenContainerDataReady(container, () => undefined);
        const fallback = document.querySelector('#before-segment-fallback')!;
        const fallbackHost = fallback.parentElement as HTMLElement;
        const contentHost = document.querySelector('[q\\:rp="1"]') as HTMLElement;
        const pendingHost = container.getParentHost(container.vNodeLocate(contentHost))!;
        const sequence = container.getHostProp(pendingHost, 'q:seq');
        expect(sequence).toContainEqual(expect.objectContaining({ $untrackedValue$: 'fallback' }));
        expect(fallbackHost.style.display).toBe('contents');
        expect(contentHost.querySelector('template[q\\:r="1"]')).toBeTruthy();

        await trigger(
          container.element,
          '#before-segment-rerender',
          'click',
          {},
          { waitForIdle: false }
        );
        await vi.waitFor(() =>
          expect((globalThis as any).__pendingBeforeSegment.clientStarted).toBe(true)
        );
        await getTestPlatform().raf(() => undefined);
        expect(document.querySelector('#before-segment-fallback')).toBe(fallback);
        expect(container.getParentHost(container.vNodeLocate(contentHost))).toBe(pendingHost);
        expect(container.getHostProp(pendingHost, 'q:seq')).toBe(sequence);
        expect(sequence).toContainEqual(expect.objectContaining({ $untrackedValue$: 'content' }));
        expect(container.getHostProp<{ delay: number }>(pendingHost, 'q:props')!.delay).toBe(1);
        expect(chunks.join('')).not.toContain('qO(1)');

        if (clientPending) {
          expect(document.querySelector('#before-segment-content')).toBeFalsy();
          expect(fallbackHost.style.display).toBe('contents');
          expect(contentHost.style.display).toBe('none');
        }
        resolveClient(clientContent);
        await waitForDrain(container);
        expect(document.querySelector('#before-segment-updated')).toBeTruthy();
        expect(document.querySelector('#before-segment-content')?.textContent).toBe('Client ready');
        expect(fallbackHost.style.display).toBe('none');
        expect(contentHost.style.display).toBe('contents');
        expect(chunks.join('')).not.toContain('qO(1)');
      } finally {
        resolveClient(clientContent);
        setPlatform(platform);
        resolveServer(<p>Segment ready</p>);
        await renderPromise;
        delete (globalThis as any).__pendingBeforeSegment;
      }
    }
  );
});
