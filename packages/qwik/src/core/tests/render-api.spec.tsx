import {
  $,
  Catch,
  Fragment as Component,
  Fragment as Signal,
  component$,
  componentQrl,
  createContextId,
  getDomContainer,
  getPlatform,
  inlinedQrl,
  Pending,
  render,
  setPlatform,
  Slot,
  useLexicalScope,
  useOn,
  useComputed$,
  useContext,
  useContextProvider,
  useServerData,
  useSignal,
  useTask$,
  type JSXOutput,
} from '@qwik.dev/core';
import type { GlobalInjections, QwikManifest } from '@qwik.dev/core/optimizer';
import { renderToStream, renderToString } from '@qwik.dev/core/server';
import {
  createDocument,
  emulateExecutionOfQwikFuncs,
  getTestPlatform,
  trigger,
} from '@qwik.dev/core/testing';
import { cleanupAttrs } from 'packages/qwik/src/testing/element-fixture';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  RenderToStreamOptions,
  RenderToStreamResult,
  RenderToStringOptions,
  RenderToStringResult,
  StreamingOptions,
  StreamWriter,
} from '../../server/types';
import { whenContainerDataReady } from '../client/dom-container';
import { vnode_getFirstChild } from '../client/vnode-utils';
import { _fnSignal, _waitOn, type _ContainerElement } from '../internal';
import { QContainerValue } from '../shared/types';
import { QContainerAttr, QwikEvContainerReady } from '../shared/utils/markers';

vi.hoisted(() => {
  vi.stubGlobal('QWIK_LOADER_DEFAULT_MINIFIED', 'min');
  vi.stubGlobal('QWIK_LOADER_DEFAULT_DEBUG', 'debug');
});

const mapping = {
  click: 'click.js',
  s_counter: 's_counter.js',
  s_click: 's_click.js',
  // Our internal symbols
  _run: 'core',
  _task: 'core',
};

const defaultManifest: QwikManifest = {
  manifestHash: 'manifest-hash',
  symbols: {},
  bundles: {},
  mapping,
  version: '1',
  preloader: 'preloader.js',
};
const manifestWithHelpers = {
  ...defaultManifest,
  core: 'core.js',
  preloader: 'preloader.js',
  qwikLoader: 'qwik-loader.js',
  bundleGraphAsset: 'assets/bundle-graph.json',
};

const ManyEventsComponent = component$(() => {
  useOn(
    'focus',
    inlinedQrl(() => {}, 's_useOnFocus')
  );
  useOn(
    'My-Custom',
    inlinedQrl(() => {}, 's_useOnMyCustom')
  );
  return (
    <div>
      <button
        onClick$={inlinedQrl(() => {}, 's_click1')}
        onDblClick$={inlinedQrl(() => {}, 's_dblclick1')}
      >
        click
      </button>
      <button
        onClick$={inlinedQrl(() => {}, 's_click2')}
        onBlur$={inlinedQrl(() => {}, 's_blur1')}
        on-anotherCustom$={inlinedQrl(() => {}, 's_anotherCustom1')}
        document:onFocus$={inlinedQrl(() => {}, 's_documentFocus1')}
        window:onClick$={inlinedQrl(() => {}, 's_windowClick1')}
      >
        click
      </button>
    </div>
  );
});

const Counter = componentQrl(
  inlinedQrl(() => {
    const count = useSignal(123);
    return (
      <button
        onClick$={inlinedQrl(
          () => {
            useLexicalScope()[0].value += 1;
          },
          's_click4',
          [count]
        )}
      >
        {count.value}
      </button>
    );
  }, 's_counter1')
);

const renderToStringAndSetPlatform = async (jsx: JSXOutput, opts: RenderToStringOptions = {}) => {
  const platform = getPlatform();
  let result: RenderToStringResult;
  try {
    result = await renderToString(jsx, { qwikLoader: 'never', ...opts });
  } finally {
    setPlatform(platform);
  }
  return result;
};

const renderToStreamAndSetPlatform = async (jsx: JSXOutput, opts: RenderToStreamOptions) => {
  const platform = getPlatform();
  let result: RenderToStreamResult;
  try {
    result = await renderToStream(jsx, { qwikLoader: 'never', ...opts });
  } finally {
    setPlatform(platform);
  }
  return result;
};

const createDeferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const createTestStream = (write: StreamWriter['write']): StreamWriter => ({ write });

describe('render api', () => {
  let document: Document;
  beforeEach(() => {
    document = createDocument();
  });

  describe('render()', () => {
    it('should render counter', async () => {
      await render(document.body, <Counter />);
      await getTestPlatform().flush();
      const container = getDomContainer(document.body);
      const vNode = vnode_getFirstChild(container.rootVNode);
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal>123</Signal>
          </button>
        </Component>
      );
      await trigger(container.element, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <Signal>124</Signal>
          </button>
        </Component>
      );
    });
    it('should pass serverData', async () => {
      const TestCmp = component$(() => {
        const myKey = useServerData<string>('my-key');
        const defaultKey = useServerData<string>('other-key', 'default-value');
        return (
          <span>
            {myKey}/{defaultKey}
          </span>
        );
      });
      await render(document.body, <TestCmp />, { serverData: { 'my-key': 'my-value' } });
      await getTestPlatform().flush();
      const container = getDomContainer(document.body);
      const vNode = vnode_getFirstChild(container.rootVNode);
      expect(vNode).toMatchVDOM(
        <Component>
          <span>
            {'my-value'}/{'default-value'}
          </span>
        </Component>
      );
    });
    it('should cleanup', async () => {
      const log: string[] = [];
      const TestCmp = component$(() => {
        useTask$(() => {
          log.push('task');
          return () => {
            log.push('cleanup');
          };
        });
        return <span />;
      });
      const { cleanup } = await render(document.body, <TestCmp />, {
        serverData: { 'my-key': 'my-value' },
      });
      await getTestPlatform().flush();
      expect(log).toEqual(['task']);
      cleanup();
      expect(log).toEqual(['task', 'cleanup']);
    });
  });
  describe('renderToString()', () => {
    it('should renderToString', async () => {
      const TestCmp = component$(() => {
        const count = useSignal(123);
        return (
          <button
            onClick$={inlinedQrl(
              () => {
                useLexicalScope()[0].value += 2;
              },
              's_click5',
              [count]
            )}
          >
            {count.value}
          </button>
        );
      });
      const result = await renderToStringAndSetPlatform(<TestCmp />, {
        containerTagName: 'div',
      });
      document = createDocument({ html: result.html });
      emulateExecutionOfQwikFuncs(document);
      const container = getDomContainer(document.body.firstChild as HTMLElement);
      await whenContainerDataReady(container, () => undefined);
      const vNode = vnode_getFirstChild(container.rootVNode);
      expect(vNode).toMatchVDOM(
        <button>
          <Signal ssr-required>123</Signal>
        </button>
      );
      await trigger(container.element, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <button>
          <Signal ssr-required>125</Signal>
        </button>
      );
    });
    describe('render result', () => {
      it('should render', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          manifest: defaultManifest,
        });
        expect(result).toMatchObject({
          isStatic: false,
          timing: expect.any(Object),
          manifest: expect.any(Object),
          html: expect.any(String),
        });
      });

      it('should have timings greater than 0', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
        });
        const timing = result.timing;
        expect(timing).toMatchObject({
          firstFlush: expect.any(Number),
          render: expect.any(Number),
          snapshot: expect.any(Number),
        });
        expect(timing.firstFlush).toBeGreaterThan(0);
        expect(timing.render).toBeGreaterThan(0);
        expect(timing.snapshot).toBeGreaterThan(0);
      });

      it('should escape invalid characters', async () => {
        const Cmp = componentQrl(
          inlinedQrl(() => {
            const obj = {
              a: '123',
              b: '<script />',
              c: '&foo',
            };
            return (
              <div data-amp="foo&bar" data-lt="foo<bar" data-gt="foo>bar" data-a='"' data-b="'">
                {JSON.stringify(obj)}
              </div>
            );
          }, 's_counter2')
        );
        const result = await renderToStringAndSetPlatform(<Cmp />, {
          containerTagName: 'div',
          manifest: defaultManifest,
        });
        expect(cleanupAttrs(result.html)).toContain(
          `<div data-amp="foo&amp;bar" data-lt="foo&lt;bar" data-gt="foo&gt;bar" data-a="&quot;" data-b="&#39;">{&quot;a&quot;:&quot;123&quot;,&quot;b&quot;:&quot;&lt;script /&gt;&quot;,&quot;c&quot;:&quot;&amp;foo&quot;}</div>`
        );
      });
    });
    describe('version', () => {
      afterEach(async () => {
        // restore default value
        const version = await import('../version');
        vi.spyOn(version, 'version', 'get').mockReturnValue('dev');
      });

      it('should render', async () => {
        const testVersion = 'qwik-v-test123';
        const version = await import('../version');
        vi.spyOn(version, 'version', 'get').mockReturnValue(testVersion);
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
        });
        expect(result.html).toContain(`q:version="${testVersion}"`);
        vi.clearAllMocks();
      });
    });
    describe('container', () => {
      it('should render', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
        });
        const document = createDocument({ html: result.html });
        const containerElement = document.querySelector('[q\\:container]') as _ContainerElement;
        emulateExecutionOfQwikFuncs(document);

        expect(containerElement.getAttribute(QContainerAttr)).toEqual(QContainerValue.PAUSED);
        await trigger(containerElement, 'button', 'click');
        expect(containerElement.getAttribute(QContainerAttr)).toEqual(QContainerValue.RESUMED);
      });
    });
    describe('base', () => {
      it('should render', async () => {
        const testBase = '/abcd/123-test/';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          base: testBase,
        });
        expect(result.html).toContain(`q:base="${testBase}"`);
      });
    });
    describe('locale', () => {
      it('should render', async () => {
        const testLocale = 'pl';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          locale: testLocale,
        });
        expect(result.html).toContain(`q:locale="${testLocale}"`);
      });
      it('should render for function', async () => {
        const testLocale = 'pl';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          locale: () => testLocale,
        });
        expect(result.html).toContain(`q:locale="${testLocale}"`);
      });
      it('should render from serverData', async () => {
        const testLocale = 'pl';
        const testServerDataLocale = 'en';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          locale: testLocale,
          serverData: {
            locale: testServerDataLocale,
          },
        });
        expect(result.html).toContain(`q:locale="${testServerDataLocale}"`);
      });
      it('should render from containerAttributes', async () => {
        const testLocale = 'en-us';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          containerAttributes: {
            locale: testLocale,
          },
        });
        expect(result.html).toContain(`q:locale="${testLocale}"`);
      });
    });
    describe('qwikLoader', () => {
      it.each([undefined, 'module'] as const)(
        'should eagerly import the module loader with a nonce (include: %s)',
        async (qwikLoader) => {
          const result = await renderToStringAndSetPlatform(
            <>
              <head />
              <body>
                <Counter />
              </body>
            </>,
            {
              manifest: manifestWithHelpers,
              qwikLoader,
              serverData: { nonce: 'test-nonce' },
            }
          );
          const document = createDocument({ html: result.html });
          const preload = document.head.querySelector('link[rel=modulepreload]')!;
          expect(preload.getAttribute('href')).toEqual('/build/qwik-loader.js');
          expect(preload.getAttribute('nonce')).toEqual('test-nonce');
          const script = preload.nextElementSibling!;
          expect(script.tagName.toLowerCase()).toEqual('script');
          expect(script.textContent).toEqual(
            'import(new URL("/build/qwik-loader.js",document.baseURI).href)'
          );
          expect(script.getAttribute('nonce')).toEqual('test-nonce');
          expect(script.getAttribute('type')).toEqual('text/javascript');
          expect(script.hasAttribute('src')).toBe(false);
          expect(script.hasAttribute('async')).toBe(false);
        }
      );

      it.each([
        'build/',
        'https://cdn.example.com/build/',
        '/build/"\\</script><script>injected</script>/',
      ])('should safely resolve the module URL against the document base (%s)', async (base) => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          manifest: manifestWithHelpers,
          qwikLoader: 'module',
          base,
        });
        const document = createDocument({ html: result.html });
        const preload = document.querySelector('link[rel=modulepreload]')!;
        const script = preload.nextElementSibling!;
        const body = script.textContent!;
        expect(preload.getAttribute('href')).toEqual(base + manifestWithHelpers.qwikLoader);
        expect(body).toMatch(/^import\(new URL\(.*?,document\.baseURI\)\.href\)$/);
        expect(body).not.toContain('<');
        expect(
          JSON.parse(body.slice('import(new URL('.length, -',document.baseURI).href)'.length))
        ).toEqual(base + manifestWithHelpers.qwikLoader);
        expect(preload.hasAttribute('nonce')).toBe(false);
        expect(script.hasAttribute('nonce')).toBe(false);
      });

      describe('inline', () => {
        it('should render at bottom as fallback', async () => {
          const result = await renderToStringAndSetPlatform(<Counter />, {
            containerTagName: 'div',
            qwikLoader: 'inline',
          });
          const document = createDocument({ html: result.html });
          // qwik loader is one before last
          const qwikLoaderScriptElement = document.body.firstChild?.lastChild
            ?.previousSibling as HTMLElement;
          expect(qwikLoaderScriptElement?.tagName.toLowerCase()).toEqual('script');
          expect(qwikLoaderScriptElement?.getAttribute('id')).toEqual('qwikloader');
          // qwik events should be the last script of body
          const eventsScriptElement = document.body.lastChild as HTMLElement;
          expect(eventsScriptElement.textContent).toContain(
            '(window._qwikEv||(window._qwikEv=[]))'
          );
        });
        it('should not render for static content and auto include', async () => {
          const result = await renderToStringAndSetPlatform(<div>static</div>, {
            containerTagName: 'div',
            qwikLoader: 'inline',
          });
          const document = createDocument({ html: result.html });
          // should not contain qwik events script for top position
          expect(document.head.lastChild?.textContent ?? '').not.toContain('window._qwikEv.push');
          expect(document.querySelectorAll('script[id=qwikloader]')).toHaveLength(0);
        });
        it('should not emit resumability data for static content with a context provider', async () => {
          const Ctx = createContextId<{ label: string }>('staticContext');
          const StaticProvider = component$(() => {
            useContextProvider(Ctx, { label: 'hello' });
            return <p>static</p>;
          });

          const result = await renderToStringAndSetPlatform(<StaticProvider />, {
            containerTagName: 'div',
            manifest: manifestWithHelpers,
            preloader: false,
            qwikLoader: 'inline',
          });

          expect(result.html).not.toContain('type="qwik/state"');
          expect(result.html).not.toContain('type="qwik/vnode"');
          expect(result.html).not.toContain('id="qwikloader"');
        });
        it('should render static context consumers without resumability data', async () => {
          const Ctx = createContextId<{ label: string }>('staticConsumerContext');
          const Consumer = component$(() => {
            return <p>{useContext(Ctx).label}</p>;
          });
          const StaticProvider = component$(() => {
            useContextProvider(Ctx, { label: 'hello' });
            return <Consumer />;
          });

          const result = await renderToStringAndSetPlatform(<StaticProvider />, {
            containerTagName: 'div',
            manifest: manifestWithHelpers,
            preloader: false,
            qwikLoader: 'inline',
          });

          expect(result.html).toContain('hello');
          expect(result.html).not.toContain('type="qwik/state"');
          expect(result.html).not.toContain('type="qwik/vnode"');
          expect(result.html).not.toContain('id="qwikloader"');
        });
        it('should render a function context value in static content', async () => {
          const Ctx = createContextId<{ fn: () => number }>('staticFunctionContext');
          const StaticProvider = component$(() => {
            useContextProvider(Ctx, { fn: () => 1 });
            return <p>static</p>;
          });

          const result = await renderToStringAndSetPlatform(<StaticProvider />, {
            containerTagName: 'div',
            manifest: manifestWithHelpers,
            preloader: false,
            qwikLoader: 'inline',
          });

          expect(result.html).toContain('<p');
          expect(result.html).not.toContain('type="qwik/state"');
          expect(result.html).not.toContain('type="qwik/vnode"');
        });
        it('should render a function context provider with a static Slot', async () => {
          const Ctx = createContextId<{ fn: () => number }>('slotFunctionContext');
          const Provider = component$(() => {
            useContextProvider(Ctx, { fn: () => 1 });
            return <Slot />;
          });
          const result = await renderToStringAndSetPlatform(
            <Provider>
              <p>static slot</p>
            </Provider>,
            {
              containerTagName: 'div',
              manifest: manifestWithHelpers,
              preloader: false,
              qwikLoader: 'inline',
            }
          );
          expect(result.html).toContain('static slot');
          expect(result.html).not.toContain('type="qwik/state"');
          expect(result.html).not.toContain('type="qwik/vnode"');
        });
        it('should reject a function context provider with a resumable Slot', async () => {
          const Ctx = createContextId<{ fn: () => number }>('resumableSlotFunctionContext');
          const Provider = component$(() => {
            useContextProvider(Ctx, { fn: () => 1 });
            return <Slot />;
          });
          await expect(
            renderToStringAndSetPlatform(
              <Provider>
                <button onClick$={() => undefined}>interact</button>
              </Provider>,
              {
                containerTagName: 'div',
                manifest: manifestWithHelpers,
                preloader: false,
                qwikLoader: 'inline',
              }
            )
          ).rejects.toThrow('Code(Q3)');
        });
        it('should read a function context value in static content', async () => {
          const Ctx = createContextId<{ fn: () => number }>('readFunctionContext');
          const Consumer = component$(() => <p>{useContext(Ctx).fn()}</p>);
          const Provider = component$(() => {
            useContextProvider(Ctx, { fn: () => 123 });
            return <Consumer />;
          });
          const result = await renderToStringAndSetPlatform(<Provider />, {
            containerTagName: 'div',
            manifest: manifestWithHelpers,
            preloader: false,
            qwikLoader: 'inline',
          });
          expect(result.html).toContain('123');
          expect(result.html).not.toContain('type="qwik/state"');
          expect(result.html).not.toContain('type="qwik/vnode"');
        });
        it('should reject a function context value in resumable content', async () => {
          const Ctx = createContextId<{ fn: () => number }>('resumableFunctionContext');
          const ResumableProvider = component$(() => {
            useContextProvider(Ctx, { fn: () => 1 });
            return <button onClick$={() => undefined}>interact</button>;
          });

          await expect(
            renderToStringAndSetPlatform(<ResumableProvider />, {
              containerTagName: 'div',
              manifest: manifestWithHelpers,
              preloader: false,
              qwikLoader: 'inline',
            })
          ).rejects.toThrow('Code(Q3)');
        });
        it('should render the Catch fallback for a function context value in resumable content', async () => {
          const Ctx = createContextId<{ fn: () => number }>('catchFunctionContext');
          const ResumableProvider = component$(() => {
            useContextProvider(Ctx, { fn: () => 1 });
            return <p>context</p>;
          });

          const result = await renderToStringAndSetPlatform(
            <>
              <button onClick$={() => undefined}>interact</button>
              <Catch fallback$={() => <p id="fallback">caught</p>}>
                <ResumableProvider />
              </Catch>
            </>,
            {
              containerTagName: 'div',
              manifest: manifestWithHelpers,
              preloader: false,
              qwikLoader: 'inline',
            }
          );

          expect(result.html).toContain('caught');
        });
        it('should render the Catch fallback when resumability appears after a function context', async () => {
          const Ctx = createContextId<{ fn: () => number }>('lateCatchFunctionContext');
          const ResumableProvider = component$(() => {
            useContextProvider(Ctx, { fn: () => 1 });
            return <p>context</p>;
          });

          const result = await renderToStringAndSetPlatform(
            <Catch fallback$={() => <p id="fallback">caught</p>}>
              <ResumableProvider />
              <button onClick$={() => undefined}>interact</button>
            </Catch>,
            {
              containerTagName: 'div',
              manifest: manifestWithHelpers,
              preloader: false,
              qwikLoader: 'inline',
            }
          );

          expect(result.html).toContain('caught');
        });
        it('should render after 30kB of SSR', async () => {
          const bigText = 'hello world '.repeat(3000); // ~30kB of text
          const result = await renderToStringAndSetPlatform(
            <div>
              <Counter />
              <div>{bigText}</div>
              <div>{bigText}</div>
            </div>,
            {
              containerTagName: 'div',
              qwikLoader: 'inline',
            }
          );
          const document = createDocument({ html: result.html });
          expect(document.querySelectorAll('script[id=qwikloader]')).toHaveLength(1);
          const notQwikLoaderScriptElement = document.body.firstChild?.lastChild
            ?.previousSibling as HTMLElement;
          expect(notQwikLoaderScriptElement?.id).not.toEqual('qwikloader');
          // qwik events should still be the last script of body
          const eventsScriptElement = document.body.lastChild as HTMLElement;
          expect(eventsScriptElement.textContent).toContain(
            '(window._qwikEv||(window._qwikEv=[]))'
          );
        });
        it('should only render inside body', async () => {
          const bigText = 'hello world '.repeat(4000);
          const result = await renderToStringAndSetPlatform(
            <>
              <head>
                <script>{bigText}</script>
              </head>
              <body>
                <Counter />
                <div>{bigText}</div>
              </body>
            </>,
            {
              containerTagName: 'html',
              qwikLoader: 'inline',
            }
          );
          const document = createDocument({ html: result.html });
          const qwikLoaderScriptElements = document.querySelectorAll('script[id=qwikloader]');
          expect(qwikLoaderScriptElements).toHaveLength(1);
          expect(qwikLoaderScriptElements[0]?.parentNode?.nodeName.toLowerCase()).toEqual('body');
        });
        it('should not render inside template', async () => {
          const bigText = 'hello world '.repeat(3000); // ~30kB of text
          const result = await renderToStringAndSetPlatform(
            <div>
              <Counter />
              <table>
                <tbody>
                  <tr>
                    <td>
                      <template>
                        <div>{bigText}</div>
                        {bigText}
                      </template>
                    </td>
                  </tr>
                  <tr>
                    <td>Before here is safe</td>
                  </tr>
                </tbody>
              </table>
            </div>,
            {
              containerTagName: 'div',
              qwikLoader: 'inline',
            }
          );
          const document = createDocument({ html: result.html });
          expect(document.querySelectorAll('script[id=qwikloader]')).toHaveLength(1);
          const notQwikLoaderScriptElement = document.body.firstChild?.lastChild
            ?.previousSibling as HTMLElement;
          expect(notQwikLoaderScriptElement?.id).not.toEqual('qwikloader');
          // qwik events should still be the last script of body
          const eventsScriptElement = document.body.lastChild as HTMLElement;
          expect(eventsScriptElement.textContent).toContain(
            '(window._qwikEv||(window._qwikEv=[]))'
          );
        });
      });
      it('should support never render', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          qwikLoader: 'never',
        });
        const document = createDocument({ html: result.html });
        expect(document.querySelectorAll('script[id=qwikloader]')).toHaveLength(0);
      });
    });
    describe('_qwikEv', () => {
      it('should render', async () => {
        const result = await renderToStringAndSetPlatform(<ManyEventsComponent />, {
          containerTagName: 'div',
          qwikLoader: 'module',
        });
        // Names are pushed as their elements render; the container-ready marker comes last
        const pushed = Array.from(
          result.html.matchAll(/\(window\._qwikEv\|\|\(window\._qwikEv=\[\]\)\)\.push\(([^)]*)\)/g),
          (match) => match[1]
        ).join(',');
        expect(pushed).toMatch(
          new RegExp(
            `^"e:focus","e:-my---custom","e:click","e:dblclick","d:focus","e:another-custom","e:blur","w:click",${QwikEvContainerReady},"[^"]+"$`
          )
        );
      });
      it('should push event names right after the element that uses them', async () => {
        const result = await renderToStringAndSetPlatform(
          <>
            <Counter />
            <div>{'hello world '.repeat(3000)}</div>
          </>,
          { containerTagName: 'div' }
        );
        const pushed = result.html.indexOf('.push("e:click");document.currentScript.remove()');
        expect(pushed).toBeGreaterThan(result.html.indexOf('<button'));
        expect(pushed).toBeLessThan(result.html.indexOf('hello world'));
        expect(result.html.split('"e:click"')).toHaveLength(2);
      });
      it('should not push event names inside a colgroup', async () => {
        const result = await renderToStringAndSetPlatform(
          <table>
            <colgroup onClick$={() => {}}>
              <col />
            </colgroup>
          </table>,
          { containerTagName: 'div' }
        );
        const document = createDocument({ html: result.html });
        expect(document.querySelectorAll('colgroup')).toHaveLength(1);
        expect(document.querySelector('colgroup > col')).toBeTruthy();
        expect(result.html).toContain('"e:click"');
      });
      it('should push pending event names before opening a colgroup', async () => {
        const result = await renderToStringAndSetPlatform(
          <table>
            <caption>
              <button onClick$={() => {}}>click</button>
            </caption>
            <colgroup>
              <col />
            </colgroup>
          </table>,
          { containerTagName: 'div' }
        );
        const pushed = result.html.indexOf('"e:click"');
        expect(pushed).toBeGreaterThan(-1);
        expect(pushed).toBeLessThan(result.html.indexOf('<colgroup'));
      });
    });
    describe('qwikFuncs', () => {
      it('should render', async () => {
        const CounterDerived = component$((props: { initial: number }) => {
          const count = useSignal(props.initial);
          return (
            <button
              onClick$={inlinedQrl(() => (useLexicalScope()[0].value += 3), 's_onClick', [count])}
            >
              Count: {_fnSignal((p0) => p0.value, [count], 'p0.value')}!
            </button>
          );
        });
        const result = await renderToStringAndSetPlatform(<CounterDerived initial={123} />, {
          containerTagName: 'div',
        });
        const document = createDocument({ html: result.html });
        const qwikFuncScriptElements = document.querySelectorAll('script[q\\:func=qwik/json]');
        expect(qwikFuncScriptElements).toHaveLength(1);
        expect(qwikFuncScriptElements[0].textContent).toMatch(
          /document\["qFuncs_(\w+)"\]=\[\(p0\)=>p0\.value\]/
        );
      });
    });
    describe('preloader', () => {
      // we need a test with a built manifest
      it('should not render in dev mode', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          manifest: defaultManifest,
        });
        const document = createDocument({ html: result.html });
        const preloadScript = document.querySelectorAll('script[q\\:type=preload]');
        expect(preloadScript).toHaveLength(0);
        expect(document.querySelectorAll('link')).toHaveLength(0);
      });
    });
    describe('containerTagName/containerAttributes', () => {
      it('should render correct container tag name', async () => {
        const testTag = 'test-tag';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: testTag,
        });
        const document = createDocument({ html: result.html });
        expect(document.body.firstChild?.nodeName.toLowerCase()).toEqual(testTag);
      });
      it('should render qwik loader but no preloader in dev mode for custom tag name', async () => {
        const testTag = 'test-tag';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: testTag,
          manifest: manifestWithHelpers,
          qwikLoader: 'module',
        });
        const document = createDocument({ html: result.html });
        const containerElement = document.body.firstChild;
        expect(containerElement?.nodeName.toLowerCase()).toEqual(testTag);
        expect(containerElement?.lastChild?.textContent ?? '').toContain('window._qwikEv');
        const scripts = document.querySelectorAll('script');
        expect(document.querySelector('link[rel=modulepreload] + script')?.textContent).toEqual(
          'import(new URL("/build/qwik-loader.js",document.baseURI).href)'
        );
        for (let i = 0; i < scripts.length; i++) {
          expect(scripts[i]?.innerHTML).not.toContain('/build/preloader.js');
        }
        const links = document.querySelectorAll('link');
        expect(links[0]?.getAttribute('href')).toEqual('/build/qwik-loader.js');
        expect(links[0]?.getAttribute('rel')).toEqual('modulepreload');
        expect(links).toHaveLength(1);
      });
      it('should render custom container attributes', async () => {
        const testAttrName = 'test-attr';
        const testAttrValue = 'test-value';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          containerAttributes: {
            [testAttrName]: testAttrValue,
          },
        });
        expect(result.html.includes(`${testAttrName}="${testAttrValue}"`)).toBeTruthy();
      });
      describe('qRender', () => {
        afterEach(async () => {
          // restore default value
          const qDev = await import('../shared/utils/qdev');
          vi.spyOn(qDev, 'qDev', 'get').mockReturnValue(true);
        });
        it('should render qRender with "ssr-dev" value in dev mode', async () => {
          const result = await renderToStringAndSetPlatform(<Counter />, {
            containerTagName: 'div',
          });
          expect(result.html.includes('q:render="ssr-dev"')).toBeTruthy();
        });
        it('should render qRender with "ssr" value in prod mode', async () => {
          const qDev = await import('../shared/utils/qdev');
          vi.spyOn(qDev, 'qDev', 'get').mockReturnValue(false);

          const result = await renderToStringAndSetPlatform(<Counter />, {
            containerTagName: 'div',
          });
          expect(result.html.includes('q:render="ssr-dev"')).toBeTruthy();
        });
        it('should render qRender with custom value in dev mode', async () => {
          const testRender = 'ssr-test';
          const result = await renderToStringAndSetPlatform(<Counter />, {
            containerTagName: 'div',
            containerAttributes: {
              'q:render': testRender,
            },
          });
          expect(result.html.includes(`q:render="${testRender}-ssr-dev"`)).toBeTruthy();
        });
        it('should render qRender with custom value in prod mode', async () => {
          const qDev = await import('../shared/utils/qdev');
          vi.spyOn(qDev, 'qDev', 'get').mockReturnValue(false);

          const testRender = 'ssr-test';
          const result = await renderToStringAndSetPlatform(<Counter />, {
            containerTagName: 'div',
            containerAttributes: {
              'q:render': testRender,
            },
          });
          expect(result.html.includes(`q:render="${testRender}-ssr-dev"`)).toBeTruthy();
        });
      });
    });
    describe('serverData', () => {
      it('should render', async () => {
        const TestCmp = componentQrl(
          inlinedQrl(() => {
            const myKey = useServerData<string>('my-key');
            const defaultKey = useServerData<string>('other-key', 'default-value');
            return (
              <span>
                {myKey}/{defaultKey}
              </span>
            );
          }, 's_cmp1')
        );

        const result = await renderToStringAndSetPlatform(<TestCmp />, {
          containerTagName: 'div',
          serverData: { 'my-key': 'my-value' },
        });
        const document = createDocument({ html: result.html });
        const componentElement = document.body.firstChild;
        expect(componentElement?.firstChild?.textContent).toEqual('my-value/default-value');
      });
    });
    describe('manifest/symbolMapper', () => {
      it('should render', async () => {
        const testManifest: QwikManifest = {
          manifestHash: 'test-manifest-hash',
          symbols: {
            symbol1: {
              canonicalFilename: 'symbol1filename',
              captures: false,
              ctxKind: 'eventHandler',
              ctxName: 'symbol1ctxname',
              displayName: 'symbol1displayname',
              hash: 'symbol1hash',
              loc: [0, 0],
              origin: 'symbol1origin',
              parent: null,
            },
          },
          bundles: {
            bundle1: {
              size: 1,
              total: 1,
              dynamicImports: [],
            },
          },
          mapping,
          version: '1',
        };
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          manifest: testManifest,
        });
        expect(result.manifest).toEqual(testManifest);
      });
      it('should render manifest hash attribute', async () => {
        const testManifestHash = 'testManifestHash';
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          manifest: {
            ...defaultManifest,
            manifestHash: testManifestHash,
          },
        });
        expect(result.html.includes(`q:manifest-hash="${testManifestHash}"`)).toBeTruthy();
      });
      it('should render manifest injections', async () => {
        const cssContent = 'body { color: red; }';
        const cssPath = '/path/to/style.css';
        const scriptPath = '/path/to/script.js';
        const result = await renderToStringAndSetPlatform(
          <>
            <head></head>
            <body>test</body>
          </>,
          {
            containerTagName: 'html',
            manifest: {
              ...defaultManifest,
              injections: [
                {
                  location: 'head',
                  tag: 'style',
                  attributes: {
                    'data-src': cssPath,
                    dangerouslySetInnerHTML: cssContent,
                  },
                },
                {
                  location: 'body',
                  tag: 'script',
                  attributes: {
                    id: 'script123',
                    src: scriptPath,
                  },
                },
              ] as GlobalInjections[],
            },
          }
        );
        const document = createDocument({ html: result.html });
        const style = document.head.querySelector('style');
        expect(style?.getAttribute('data-src')).toEqual(cssPath);
        expect(style?.innerHTML).toEqual(cssContent);
        expect(style?.parentNode?.nodeName.toLowerCase()).toEqual('head');

        const script = document.body.querySelector('#script123');
        expect(script?.getAttribute('src')).toEqual(scriptPath);
        expect(script?.parentNode?.nodeName.toLowerCase()).toEqual('body');
      });
    });
    describe('debug', () => {
      it('should emit qwik loader with debug mode', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          debug: true,
          qwikLoader: 'inline',
        });
        expect(cleanupAttrs(result.html)).toContain(
          '<script id="qwikloader" async type="module">debug</script>'
        );
      });

      it('should emit qwik loader without debug mode', async () => {
        const result = await renderToStringAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          debug: false,
          qwikLoader: 'inline',
        });
        expect(cleanupAttrs(result.html)).toContain(
          '<script id="qwikloader" async type="module">min</script>'
        );
      });
    });
  });

  describe('renderToStream()', () => {
    const AsyncDocument = component$(() => {
      _waitOn(Promise.resolve());
      return (
        <>
          <head>
            <title>page</title>
          </head>
          <body>
            <Slot />
          </body>
        </>
      );
    });

    describe('render result', () => {
      it('should renderToStream', async () => {
        const chunks: string[] = [];
        const write = (chunk: string) => {
          chunks.push(chunk);
        };
        const stream = createTestStream(write);
        await renderToStreamAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          stream,
        });
        document = createDocument({ html: chunks.join('') });
        emulateExecutionOfQwikFuncs(document);
        const container = getDomContainer(document.body.firstChild as HTMLElement);
        await whenContainerDataReady(container, () => undefined);
        const vNode = vnode_getFirstChild(container.rootVNode);
        expect(vNode).toMatchVDOM(
          <button>
            <Signal ssr-required>123</Signal>
          </button>
        );
        await trigger(container.element, 'button', 'click');
        expect(vNode).toMatchVDOM(
          <button>
            <Signal ssr-required>124</Signal>
          </button>
        );
      });
    });
    describe('stream', () => {
      it('should render', async () => {
        const stream = createTestStream(vi.fn());
        await renderToStreamAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          stream,
        });
        expect(stream.write).toHaveBeenCalled();
      });
    });
    describe('onBeforeFirstFlush', () => {
      const FlushThrower = component$((): JSXOutput => {
        throw new Error('flush boom');
      });

      it('reports an SSR-caught boundary error before the first chunk is written', async () => {
        const calls: Array<{ hasCaughtError: boolean; chunksAtCall: number }> = [];
        const chunks: string[] = [];
        await renderToStreamAndSetPlatform(
          <Catch fallback$={$(() => 'fb')}>
            <FlushThrower />
          </Catch>,
          {
            containerTagName: 'div',
            stream: createTestStream((chunk) => {
              chunks.push(chunk as string);
            }),
            onBeforeFirstFlush: (info) =>
              calls.push({
                hasCaughtError: info.hasCaughtError,
                chunksAtCall: chunks.length,
              }),
          }
        );
        expect(calls).toEqual([{ hasCaughtError: true, chunksAtCall: 0 }]);
      });

      it('reports no boundary error on a healthy render', async () => {
        const calls: boolean[] = [];
        const result = await renderToStreamAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          stream: createTestStream(vi.fn()),
          onBeforeFirstFlush: (info) => calls.push(info.hasCaughtError),
        });
        expect(calls).toEqual([false]);
        expect(result.hasCaughtError).toBe(false);
      });

      it('a catch after the first flush is reported on the result, not the callback', async () => {
        const calls: boolean[] = [];
        const result = await renderToStreamAndSetPlatform(
          <>
            {'x'.repeat(25000)}
            <Catch fallback$={$(() => 'fb')}>
              <FlushThrower />
            </Catch>
          </>,
          {
            containerTagName: 'div',
            stream: createTestStream(vi.fn()),
            onBeforeFirstFlush: (info) => calls.push(info.hasCaughtError),
          }
        );
        expect(calls).toEqual([false]);
        expect(result.hasCaughtError).toBe(true);
      });

      it('reports a catch under an async document root', async () => {
        const calls: Array<{ hasCaughtError: boolean; chunksAtCall: number }> = [];
        const chunks: string[] = [];
        await renderToStreamAndSetPlatform(
          <AsyncDocument>
            <Catch fallback$={$(() => 'fb')}>
              <FlushThrower />
            </Catch>
          </AsyncDocument>,
          {
            containerTagName: 'html',
            stream: createTestStream((chunk) => {
              chunks.push(chunk as string);
            }),
            onBeforeFirstFlush: (info) =>
              calls.push({
                hasCaughtError: info.hasCaughtError,
                chunksAtCall: chunks.length,
              }),
          }
        );
        expect(calls).toEqual([{ hasCaughtError: true, chunksAtCall: 0 }]);
      });
    });

    describe('first flush', () => {
      const Gated = component$(() => {
        _waitOn(useServerData<Promise<void>>('gate', Promise.resolve()));
        return <p>gated</p>;
      });
      const GatedTitle = component$(() => {
        _waitOn(useServerData<Promise<void>>('gate', Promise.resolve()));
        return <title>gated</title>;
      });
      const Thrower = component$((): JSXOutput => {
        throw new Error('first flush boom');
      });
      const renderDocument = (jsx: JSXOutput, opts: Partial<RenderToStreamOptions> = {}) => {
        const chunks: string[] = [];
        const render = renderToStreamAndSetPlatform(jsx, {
          containerTagName: 'html',
          stream: createTestStream((chunk) => {
            chunks.push(chunk as string);
          }),
          ...opts,
        });
        return { chunks, render };
      };

      describe('document head', () => {
        it('an async root writes nothing before body opens', async () => {
          const { chunks, render } = renderDocument(<AsyncDocument />);
          await render;

          expect(chunks[0]).toContain('<body');
        });

        it('a slow head stays held until body opens', async () => {
          const { chunks, render } = renderDocument(
            <>
              <head>
                <GatedTitle />
              </head>
              <body />
            </>
          );
          await render;

          expect(chunks[0]).toContain('<body');
        });

        it('a head past maximumInitialChunk stays held until body opens', async () => {
          const { chunks, render } = renderDocument(
            <>
              <head>
                <title>{'x'.repeat(2000)}</title>
              </head>
              <body />
            </>,
            { streaming: { inOrder: { strategy: 'auto', maximumInitialChunk: 1000 } } }
          );
          await render;

          expect(chunks[0]).toContain('</head>');
        });

        it('a maximumInitialChunk of 0 still holds the doctype', async () => {
          const { chunks, render } = renderDocument(<AsyncDocument />, {
            streaming: { inOrder: { strategy: 'auto', maximumInitialChunk: 0 } },
          });
          await render;

          expect(chunks[0]).toContain('</head>');
        });
      });

      describe('document body', () => {
        it('the first await after body opens flushes', async () => {
          const gate = createDeferred();
          const { chunks, render } = renderDocument(
            <AsyncDocument>
              <p>shell</p>
              <Gated />
            </AsyncDocument>,
            { serverData: { gate: gate.promise } }
          );

          await vi.waitFor(() => expect(chunks.join('')).toContain('shell'));
          expect(chunks.join('')).not.toContain('gated');

          gate.resolve();
          await render;
          expect(chunks.join('')).toContain('gated');
        });

        it('a Pending fallback flushes before its content resolves', async () => {
          const gate = createDeferred();
          const { chunks, render } = renderDocument(
            <AsyncDocument>
              <Pending fallback$={() => <span>Loading...</span>}>
                <Gated />
              </Pending>
            </AsyncDocument>,
            { serverData: { gate: gate.promise }, streaming: { outOfOrder: true } }
          );

          await vi.waitFor(() => expect(chunks.join('')).toContain('Loading...'));
          expect(chunks.join('')).not.toContain('gated');

          gate.resolve();
          await render;
          expect(chunks.join('')).toContain('gated');
        });
      });

      describe('documents without body', () => {
        it('a head-only document writes at the final flush', async () => {
          const { chunks, render } = renderDocument(
            <head>
              <GatedTitle />
            </head>
          );
          await render;

          expect(chunks).toHaveLength(1);
          expect(chunks[0]).toContain('<title');
          expect(chunks[0]).toContain('gated');
        });
      });

      describe('crashes', () => {
        it('a crash before the first flush writes nothing and rejects', async () => {
          const { chunks, render } = renderDocument(
            <AsyncDocument>
              <Thrower />
            </AsyncDocument>
          );

          await expect(render).rejects.toThrow('first flush boom');
          expect(chunks).toEqual([]);
        });

        it('a crash after the first flush keeps what it wrote', async () => {
          const { chunks, render } = renderDocument(
            <AsyncDocument>
              <p>shell</p>
              <Gated />
              <Thrower />
            </AsyncDocument>
          );

          await expect(render).rejects.toThrow('first flush boom');
          expect(chunks.join('')).toContain('shell');
        });
      });

      describe('renders that never hold', () => {
        it('a containerTagName render flushes before its first await', async () => {
          const gate = createDeferred();
          const { chunks, render } = renderDocument(<Gated />, {
            containerTagName: 'div',
            serverData: { gate: gate.promise },
          });

          await vi.waitFor(() => expect(chunks.join('')).toContain('<div'));
          expect(chunks.join('')).not.toContain('gated');

          gate.resolve();
          await render;
        });

        it('direct streaming writes the doctype straight through', async () => {
          const { chunks, render } = renderDocument(<AsyncDocument />, {
            streaming: { inOrder: { strategy: 'direct' } },
          });
          await render;

          expect(chunks[0]).toBe('<!DOCTYPE html>');
        });
      });
    });

    describe('streaming', () => {
      it('should render all at once', async () => {
        const write = vi.fn();
        const stream = createTestStream(write);
        const streaming: StreamingOptions = {
          inOrder: {
            strategy: 'disabled',
          },
        };
        await renderToStreamAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          stream,
          streaming,
        });
        expect(stream.write).toHaveBeenCalledTimes(1);
      });
      it('should render by direct streaming', async () => {
        const write = vi.fn();
        const stream = createTestStream(write);
        const streaming: StreamingOptions = {
          inOrder: {
            strategy: 'direct',
          },
        };
        await renderToStreamAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          stream,
          streaming,
        });
        expect(write.mock.calls.length).toBeGreaterThan(50);
      });
      it('should handle jsx promise rejection while a flush is pending', async () => {
        const firstWrite = createDeferred();
        let writeCount = 0;
        const unhandledRejections: unknown[] = [];
        const onUnhandledRejection = (reason: unknown) => {
          unhandledRejections.push(reason);
        };
        const stream = createTestStream(() => {
          writeCount++;
          if (writeCount === 1) {
            return firstWrite.promise;
          }
        });

        process.on('unhandledRejection', onUnhandledRejection);
        try {
          const renderPromise = renderToStreamAndSetPlatform(
            <div>
              prefix
              {Promise.reject(new Error('jsx promise failed'))}
            </div>,
            {
              containerTagName: 'div',
              stream,
              streaming: {
                inOrder: { strategy: 'disabled' },
              },
            }
          );
          await new Promise((resolve) => setImmediate(resolve));

          expect(unhandledRejections).toEqual([]);

          firstWrite.resolve();
          await expect(renderPromise).rejects.toThrow('jsx promise failed');
        } finally {
          process.off('unhandledRejection', onUnhandledRejection);
        }
      });
      it('should handle async component rejection while a flush is pending', async () => {
        const firstWrite = createDeferred();
        let writeCount = 0;
        const unhandledRejections: unknown[] = [];
        const onUnhandledRejection = (reason: unknown) => {
          unhandledRejections.push(reason);
        };
        const AsyncReject = component$(() => {
          const result = useComputed$<JSXOutput>(() =>
            Promise.reject(new Error('async component failed'))
          );
          return result.value;
        });
        const stream = createTestStream(() => {
          writeCount++;
          if (writeCount === 1) {
            return firstWrite.promise;
          }
        });

        process.on('unhandledRejection', onUnhandledRejection);
        try {
          const renderPromise = renderToStreamAndSetPlatform(
            <div>
              prefix
              <AsyncReject />
            </div>,
            {
              containerTagName: 'div',
              stream,
              streaming: {
                inOrder: { strategy: 'disabled' },
              },
            }
          );
          await new Promise((resolve) => setImmediate(resolve));

          expect(unhandledRejections).toEqual([]);

          firstWrite.resolve();
          await expect(renderPromise).rejects.toThrow('async component failed');
        } finally {
          process.off('unhandledRejection', onUnhandledRejection);
        }
      });
      it('should handle out-of-order Pending content rejection while a flush is pending', async () => {
        const firstWrite = createDeferred();
        let writeCount = 0;
        const unhandledRejections: unknown[] = [];
        const onUnhandledRejection = (reason: unknown) => {
          unhandledRejections.push(reason);
        };
        const Throwing = component$(() => {
          throw new Error('pending content failed');
        });
        const stream = createTestStream(() => {
          writeCount++;
          if (writeCount === 1) {
            return firstWrite.promise;
          }
        });

        process.on('unhandledRejection', onUnhandledRejection);
        try {
          const renderPromise = renderToStreamAndSetPlatform(
            <div>
              <Pending fallback$={() => <span>Loading...</span>}>
                <Throwing />
              </Pending>
            </div>,
            {
              containerTagName: 'div',
              stream,
              streaming: {
                inOrder: { strategy: 'disabled' },
                outOfOrder: true,
              },
            }
          );
          await new Promise((resolve) => setImmediate(resolve));

          expect(unhandledRejections).toEqual([]);

          firstWrite.resolve();
          await expect(renderPromise).rejects.toThrow('pending content failed');
        } finally {
          process.off('unhandledRejection', onUnhandledRejection);
        }
      });
      it('should wait for an async direct write before emitting the next one', async () => {
        const firstWrite = createDeferred();
        let writeCount = 0;
        const stream = createTestStream(() => {
          writeCount++;
          if (writeCount === 1) {
            return firstWrite.promise;
          }
          return Promise.resolve();
        });
        const streaming: StreamingOptions = {
          inOrder: {
            strategy: 'direct',
          },
        };
        const LargeOutput = component$(() => (
          <div>
            {Array.from({ length: 40 }, (_, i) => (
              <span key={i}>{`chunk-${i}-` + 'x'.repeat(20)}</span>
            ))}
          </div>
        ));

        const renderPromise = renderToStreamAndSetPlatform(<LargeOutput />, {
          containerTagName: 'div',
          stream,
          streaming,
        });

        await vi.waitFor(() => expect(writeCount).toBeGreaterThan(0));
        await Promise.resolve();
        await Promise.resolve();
        // Direct mode should also serialize async writes. If this becomes > 1
        // before the first promise resolves, direct streaming is still
        // ignoring downstream backpressure.
        expect(writeCount).toBe(1);

        firstWrite.resolve();
        await renderPromise;

        expect(writeCount).toBeGreaterThan(1);
      });
      it('should render chunk by chunk with auto streaming', async () => {
        const stream = createTestStream(vi.fn());
        const streaming: StreamingOptions = {
          inOrder: {
            strategy: 'auto',
            maximumInitialChunk: 200,
            maximumChunk: 100,
          },
        };
        await renderToStreamAndSetPlatform(<Counter />, {
          containerTagName: 'div',
          stream,
          streaming,
        });
        // This can change when the size of the output changes
        expect(stream.write).toHaveBeenCalledTimes(5);
      });

      it('should wait for an async flush before emitting the next chunk', async () => {
        const firstWrite = createDeferred();
        let writeCount = 0;
        const stream = createTestStream(() => {
          writeCount++;
          if (writeCount === 1) {
            return firstWrite.promise;
          }
          return Promise.resolve();
        });
        const streaming: StreamingOptions = {
          inOrder: {
            strategy: 'auto',
            maximumInitialChunk: 50,
            maximumChunk: 50,
          },
        };
        const LargeOutput = component$(() => (
          <div>
            {Array.from({ length: 40 }, (_, i) => (
              <span key={i}>{`chunk-${i}-` + 'x'.repeat(20)}</span>
            ))}
          </div>
        ));

        const renderPromise = renderToStreamAndSetPlatform(<LargeOutput />, {
          containerTagName: 'div',
          stream,
          streaming,
        });

        await vi.waitFor(() => expect(writeCount).toBeGreaterThan(0));
        await Promise.resolve();
        await Promise.resolve();
        // The first async write is still unresolved here, so starting a second
        // write would mean the renderer ignored downstream backpressure and let
        // multiple flushes overlap in flight.
        expect(writeCount).toBe(1);

        firstWrite.resolve();
        await renderPromise;

        expect(writeCount).toBeGreaterThan(1);
      });
    });
  });
});
