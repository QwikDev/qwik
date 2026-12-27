import {
  Catch,
  Fragment as Component,
  Fragment as Signal,
  component$,
  createContextId,
  useComputed$,
  useContext,
  useContextProvider,
  useSignal,
  useStore,
  useTask$,
  useVisibleTask$,
  type Signal as SignalType,
} from '@qwik.dev/core';
import { _jsxSorted } from '@qwik.dev/core/internal';
import { domRender, ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { isElement } from '../../testing/html';
import { delay } from '../shared/utils/promises';

const debug = false; //true;
Error.stackTraceLimit = 100;

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: ref', ({ render }) => {
  describe('useVisibleTask$', () => {
    it('should handle ref prop', async () => {
      const Cmp = component$(() => {
        const v = useSignal<Element>();
        useVisibleTask$(() => {
          v.value!.textContent = 'Abcd';
        });
        return <p ref={v}>Hello Qwik</p>;
      });

      const { document } = await render(<Cmp />, { debug });

      await trigger(document.body, 'p', 'qvisible');

      await expect(document.querySelector('p')).toMatchDOM(<p>Abcd</p>);
    });
  });

  it('should execute function', async () => {
    (global as any).logs = [] as string[];
    const Cmp = component$(() => {
      return (
        <div
          ref={(element) => {
            (global as any).logs.push('ref function', element);
          }}
        ></div>
      );
    });

    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <div></div>
      </Component>
    );

    expect((global as any).logs[0]).toEqual('ref function');
    expect((global as any).logs[1]).toBeDefined();
    (global as any).logs = undefined;
  });

  describe('function ref of an element that mounts on the client', () => {
    it('should receive the element in the document, with its attributes and children', async () => {
      const Child = component$(() => <span>child</span>);
      const Probe = component$(() => {
        const seen = useSignal('');
        return (
          <div
            ref={(el) => {
              seen.value = `${el.isConnected} ${el.getAttribute('data-after')} ${el.textContent}`;
            }}
            data-after="set"
          >
            <Child />
            <p>{seen.value}</p>
          </div>
        );
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && <Probe />}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('p')!.textContent).toBe('true set child');
    });

    it('should show the fallback of the nearest Catch when it throws', async () => {
      const Probe = component$(() => (
        <div
          ref={() => {
            throw new Error('ref failed');
          }}
        ></div>
      ));
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && (
              <Catch fallback$={(error) => <p>{(error as Error).message}</p>}>
                <Probe />
              </Catch>
            )}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('p')!.textContent).toBe('ref failed');
    });

    it('should not run for an element that is removed before it reaches the document', async () => {
      (globalThis as any).calls = 0;
      const Hide = component$<{ show: SignalType<boolean> }>(({ show }) => {
        useTask$(() => {
          show.value = false;
        });
        return <span></span>;
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && (
              <div ref={() => (globalThis as any).calls++}>
                <Hide show={open} />
              </div>
            )}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('div')).toBeFalsy();
      expect((globalThis as any).calls).toBe(0);
      (globalThis as any).calls = undefined;
    });

    it('should wait for a pending async value that it reads', async () => {
      (globalThis as any).calls = [];
      const Probe = component$(() => {
        const data = useComputed$(async () => {
          await delay(10);
          return 'loaded';
        });
        return (
          <div
            ref={(el) => {
              const value = data.value;
              (globalThis as any).calls.push(`${value} ${el.isConnected}`);
            }}
          ></div>
        );
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && (
              <Catch fallback$={() => <p>fallback</p>}>
                <Probe />
              </Catch>
            )}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await vi.waitFor(() => expect((globalThis as any).calls).toEqual(['loaded true']));

      expect(document.querySelector('p')).toBeFalsy();
      (globalThis as any).calls = undefined;
    });

    it('should not run for an element that is removed while it waits for an async value', async () => {
      (globalThis as any).calls = [];
      let resolve!: (value: string) => void;
      (globalThis as any).pending = new Promise<string>((r) => (resolve = r));
      const Probe = component$(() => {
        const data = useComputed$(async () => (globalThis as any).pending as Promise<string>);
        return (
          <div
            ref={() => {
              (globalThis as any).calls.push('called');
              (globalThis as any).calls.push(data.value);
            }}
          ></div>
        );
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = !open.value)}></button>
            {open.value && <Probe />}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'button', 'click');
      resolve('loaded');
      await delay(0);

      expect(document.querySelector('div')).toBeFalsy();
      expect((globalThis as any).calls).toEqual(['called']);
      (globalThis as any).calls = (globalThis as any).pending = undefined;
    });

    it('should not run when creating its element fails', async () => {
      (globalThis as any).calls = 0;
      const Probe = component$(() =>
        _jsxSorted(
          'textarea',
          null,
          { ref: () => (globalThis as any).calls++, value: { not: 'a string' } },
          null,
          0,
          null
        )
      );
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && (
              <Catch fallback$={() => <p>fallback</p>}>
                <Probe />
              </Catch>
            )}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('p')).toBeTruthy();
      expect((globalThis as any).calls).toBe(0);
      (globalThis as any).calls = undefined;
    });

    it('should run before the visible tasks of its component', async () => {
      (globalThis as any).order = [];
      const Probe = component$(() => {
        useVisibleTask$(() => {
          (globalThis as any).order.push('visible task');
        });
        return <div ref={() => (globalThis as any).order.push('ref')}></div>;
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && <Probe />}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'div', 'qvisible');

      expect((globalThis as any).order).toEqual(['ref', 'visible task']);
      (globalThis as any).order = undefined;
    });

    it('should run before the visible tasks of its component when it waits for an async value', async () => {
      (globalThis as any).order = [];
      let resolve!: (value: string) => void;
      (globalThis as any).pending = new Promise<string>((r) => (resolve = r));
      const Probe = component$(() => {
        const data = useComputed$(async () => (globalThis as any).pending as Promise<string>);
        useVisibleTask$(() => {
          (globalThis as any).order.push('visible task');
        });
        return <div ref={() => (globalThis as any).order.push(`ref ${data.value}`)}></div>;
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && <Probe />}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'div', 'qvisible');
      expect((globalThis as any).order).toEqual([]);
      resolve('loaded');

      await vi.waitFor(() =>
        expect((globalThis as any).order).toEqual(['ref loaded', 'visible task'])
      );
      (globalThis as any).order = (globalThis as any).pending = undefined;
    });

    it('should run after the ref that it replaces when that one waits for an async value', async () => {
      (globalThis as any).calls = [];
      let resolve!: (value: string) => void;
      (globalThis as any).pending = new Promise<string>((r) => (resolve = r));
      const App = component$(() => {
        const count = useSignal(0);
        const data = useComputed$(async () => (globalThis as any).pending as Promise<string>);
        const value = count.value;
        return (
          <main>
            <button onClick$={() => count.value++}></button>
            {value > 0 &&
              _jsxSorted(
                'div',
                {
                  ref: () =>
                    (globalThis as any).calls.push(value === 1 ? `old ${data.value}` : 'new'),
                },
                null,
                null,
                0,
                'key'
              )}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'button', 'click');
      resolve('loaded');

      await vi.waitFor(() => expect((globalThis as any).calls).toEqual(['old loaded', 'new']));
      (globalThis as any).calls = (globalThis as any).pending = undefined;
    });

    it('should not hold back a visible task once its element is removed', async () => {
      (globalThis as any).calls = [];
      (globalThis as any).pending = new Promise<string>(() => {});
      const Panel = component$(() => {
        const show = useSignal(true);
        const data = useComputed$(async () => (globalThis as any).pending as Promise<string>);
        useVisibleTask$(() => {
          (globalThis as any).calls.push('visible task');
        });
        return (
          <section onClick$={() => (show.value = false)}>
            {show.value && <div ref={() => (globalThis as any).calls.push(data.value)}></div>}
          </section>
        );
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && <Panel />}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'section', 'qvisible');
      expect((globalThis as any).calls).toEqual([]);
      await trigger(document.body, 'section', 'click');

      expect(document.querySelector('div')).toBeFalsy();
      expect((globalThis as any).calls).toEqual(['visible task']);
      (globalThis as any).calls = (globalThis as any).pending = undefined;
    });

    it('should run before the qinit handlers of its element', async () => {
      (globalThis as any).order = [];
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = true)}></button>
            {open.value && (
              <div
                document:onQInit$={() => {}}
                ref={() => (globalThis as any).order.push('ref')}
              ></div>
            )}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      // The loader runs qinit handlers as soon as it gets the event.
      (document.defaultView as any)._qwikEv = {
        push: (event: string) => (globalThis as any).order.push(event),
      };
      await trigger(document.body, 'button', 'click');

      expect((globalThis as any).order).toEqual(['ref', 'd:qinit']);
      (globalThis as any).order = undefined;
    });

    it('should not run a visible task that waits for it once the component is removed', async () => {
      (globalThis as any).calls = [];
      let resolve!: (value: string) => void;
      (globalThis as any).pending = new Promise<string>((r) => (resolve = r));
      const Probe = component$(() => {
        const data = useComputed$(async () => (globalThis as any).pending as Promise<string>);
        useVisibleTask$(() => {
          (globalThis as any).calls.push('visible task');
        });
        return <div ref={() => (globalThis as any).calls.push(data.value)}></div>;
      });
      const App = component$(() => {
        const open = useSignal(false);
        return (
          <main>
            <button onClick$={() => (open.value = !open.value)}></button>
            {open.value && <Probe />}
          </main>
        );
      });

      const { document } = await render(<App />, { debug });
      await trigger(document.body, 'button', 'click');
      await trigger(document.body, 'div', 'qvisible');
      await trigger(document.body, 'button', 'click');
      resolve('loaded');
      await delay(10);

      expect(document.querySelector('div')).toBeFalsy();
      expect((globalThis as any).calls).toEqual([]);
      (globalThis as any).calls = (globalThis as any).pending = undefined;
    });
  });

  it('should serialize array of refs', async () => {
    (globalThis as any).element = [] as HTMLElement[];

    const Parent = component$(() => {
      const childElements = useSignal<HTMLElement[]>([]);

      useVisibleTask$(() => {
        (globalThis as any).element.push(childElements.value[0]);
      });

      return <div ref={(element) => childElements.value.push(element)}></div>;
    });

    const { document } = await render(<Parent />, { debug });

    await trigger(document.body, 'div', 'qvisible');

    expect(isElement((globalThis as any).element[0])).toBeTruthy();
    (globalThis as any).element = undefined;
  });

  it('should serialize object of refs', async () => {
    (globalThis as any).element = [] as HTMLElement[];

    const Parent = component$(() => {
      const childElements = useSignal<{ obj: HTMLElement[] }>({ obj: [] });

      useVisibleTask$(() => {
        (globalThis as any).element.push(childElements.value.obj[0]);
      });

      return <div ref={(element) => childElements.value.obj.push(element)}></div>;
    });

    const { document } = await render(<Parent />, { debug });

    await trigger(document.body, 'div', 'qvisible');

    expect(isElement((globalThis as any).element[0])).toBeTruthy();
    (globalThis as any).element = undefined;
  });

  it('should serialize refs inside store', async () => {
    (globalThis as any).element = [] as HTMLElement[];

    const Parent = component$(() => {
      const childElements = useStore<{ obj: HTMLElement[] }>({ obj: [] });

      useVisibleTask$(() => {
        (globalThis as any).element.push(childElements.obj[0]);
      });

      return <div ref={(element) => childElements.obj.push(element)}></div>;
    });

    const { document } = await render(<Parent />, { debug });

    await trigger(document.body, 'div', 'qvisible');

    expect(isElement((globalThis as any).element[0])).toBeTruthy();
    (globalThis as any).element = undefined;
  });

  describe('should serialize refs inside context', () => {
    it('should serialize refs from child component', async () => {
      (globalThis as any).element = [] as HTMLElement[];

      const contextId = createContextId('test');

      const Child = component$(() => {
        const store = useContext<any>(contextId);
        return <span ref={(element) => store.refs.push(element)}></span>;
      });

      const Parent = component$(() => {
        const store = useStore({
          refs: [],
        });
        useContextProvider(contextId, store);
        useVisibleTask$(() => {
          (globalThis as any).element.push(store.refs[0]);
        });
        return (
          <div>
            <Child />
          </div>
        );
      });

      const { document } = await render(<Parent />, { debug });

      await trigger(document.body, 'div', 'qvisible');

      expect(isElement((globalThis as any).element[0])).toBeTruthy();
      (globalThis as any).element = undefined;
    });

    it('should serialize refs from parent component', async () => {
      (globalThis as any).element = [] as HTMLElement[];

      const contextId = createContextId('test');

      const Child = component$(() => {
        useContext<any>(contextId);
        return <span></span>;
      });

      const Parent = component$(() => {
        const store = useStore<any>({
          refs: [],
        });
        useContextProvider(contextId, store);
        useVisibleTask$(() => {
          (globalThis as any).element.push(store.refs[0]);
        });
        return (
          <div ref={(element) => store.refs.push(element)}>
            <Child />
          </div>
        );
      });

      const { document } = await render(<Parent />, { debug });

      await trigger(document.body, 'div', 'qvisible');

      expect(isElement((globalThis as any).element[0])).toBeTruthy();
      (globalThis as any).element = undefined;
    });
  });

  it('should skip null refs', async () => {
    const Cmp = component$(() => {
      return <div ref={null!}></div>;
    });

    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <div></div>
      </Component>
    );
  });

  it('should skip undefined refs', async () => {
    const Cmp = component$(() => {
      return <div ref={undefined}></div>;
    });

    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <div></div>
      </Component>
    );
  });

  it('should track element ref', async () => {
    const Cmp = component$(() => {
      const element = useSignal<HTMLDivElement>();
      const signal = useSignal(0);

      useVisibleTask$(({ track }) => {
        track(element);
        signal.value++;
      });

      return (
        <div id="ref-test">
          <div ref={element}>Test</div>
          {signal.value}
        </div>
      );
    });

    const { vNode, document } = await render(<Cmp />, { debug });
    await trigger(document.body, '[id="ref-test"]', 'qvisible');

    expect(vNode).toMatchVDOM(
      <Component>
        <div id="ref-test">
          <div>Test</div>
          <Signal ssr-required>1</Signal>
        </div>
      </Component>
    );
  });
});
