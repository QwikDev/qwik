import {
  $,
  Catch,
  component$,
  useComputed$,
  useSignal,
  Slot,
  useTask$,
  type Signal,
  useVisibleTask$,
  Pending,
  type QRL,
} from '@qwik.dev/core';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { testRenderer } from '../test-utils';

const build = vi.hoisted(() => ({ isDev: true }));
vi.mock('@qwik.dev/core/build', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get isDev() {
    return build.isDev;
  },
}));

const { name, render } = testRenderer;

const AsyncFallback = component$(async (props: { label: string; message: string }) => {
  await Promise.resolve();
  return (
    <p id="async-fallback">
      {props.label}: {props.message}
    </p>
  );
});

const Thrower = component$(() => {
  throw new Error('render failed');
  return null;
});

describe(`${name}: Catch`, () => {
  it('catches an application error with plugin metadata', async () => {
    const Broken = component$(() => {
      throw Object.assign(new Error('application failed'), { plugin: 'application' });
      return null;
    });
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
        <Broken />
      </Catch>
    ));
    const result = await render(App);
    try {
      expect(result.container.querySelector('#fallback')?.textContent).toBe('application failed');
    } finally {
      result.cleanup();
    }
  });

  it.each(['task-sync', 'task-async', 'computed-sync', 'computed-async'] as const)(
    'catches %s cleanup errors when removing a branch',
    async (kind) => {
      const Child = component$<{ kind: string }>(({ kind }) => {
        useTask$(({ cleanup }) => {
          if (kind.startsWith('task')) {
            cleanup(() => {
              if (kind.endsWith('async')) {
                return Promise.reject(new Error('cleanup failed'));
              }
              throw new Error('cleanup failed');
            });
          }
        });
        const value = useComputed$<string>(({ cleanup }) => {
          if (kind.startsWith('computed')) {
            cleanup(() => {
              if (kind.endsWith('async')) {
                return Promise.reject(new Error('cleanup failed'));
              }
              throw new Error('cleanup failed');
            });
          }
          return 'child';
        });
        return <p id="child">{value.value}</p>;
      });
      const App = component$<{ kind: string }>(({ kind }) => {
        const show = useSignal(false);
        return (
          <>
            <button
              id="toggle"
              onClick$={() => {
                show.value = !show.value;
              }}
            >
              toggle
            </button>
            <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
              {show.value ? <Child kind={kind} /> : null}
            </Catch>
          </>
        );
      });
      const result = await render(App, { props: { kind } });
      try {
        await result.qwikLoader?.dispatch(result.container.querySelector('#toggle')!, 'click');
        expect(result.container.querySelector('#child')?.textContent).toBe('child');
        await result.qwikLoader?.dispatch(result.container.querySelector('#toggle')!, 'click');
        expect(result.container.querySelector('#fallback')?.textContent).toBe('cleanup failed');
        expect(result.container.querySelector('#child')).toBeFalsy();
      } finally {
        result.cleanup();
      }
    }
  );

  it.each(['event', 'task'] as const)(
    'keeps shared state when a %s failure replaces its subtree',
    async (mode) => {
      const Content = component$<{ count: Signal<number>; mode: string }>(({ count, mode }) => {
        useTask$(() => {
          if (mode === 'task' && count.value > 0) {
            throw new Error('task failed');
          }
        });
        return (
          <button
            id="fail"
            onClick$={() => {
              count.value++;
              if (mode === 'event') {
                throw new Error('event failed');
              }
            }}
          >
            fail
          </button>
        );
      });
      const App = component$<{ mode: string }>(({ mode }) => {
        const count = useSignal(0);
        return (
          <>
            <Catch
              fallback$={(error) => (
                <button id="fallback" onClick$={() => count.value++}>
                  {error.message}: {count.value}
                </button>
              )}
            >
              <Content count={count} mode={mode} />
            </Catch>
            <output>{count.value}</output>
          </>
        );
      });
      const result = await render(App, { props: { mode } });
      try {
        expect(result.container.querySelector('#fail'), result.container.innerHTML).toBeTruthy();
        await result.qwikLoader?.dispatch(result.container.querySelector('#fail')!, 'click');
        expect(result.container.querySelector('#fallback')?.textContent).toBe(`${mode} failed: 1`);
        expect(result.container.querySelector('#fail')).toBeFalsy();
        await result.qwikLoader?.dispatch(result.container.querySelector('#fallback')!, 'click');
        expect(result.container.querySelector('output')?.textContent).toBe('2');
      } finally {
        result.cleanup();
      }
    }
  );

  it('renders a local QRL fallback with captures and preserved callback arguments', async () => {
    const App = component$(() => {
      const label = useSignal('caught');
      const fallback = $((error: Error) => (
        <AsyncFallback label={label.value} message={error.message} />
      ));
      return (
        <>
          <Catch fallback$={fallback}>
            <Thrower />
          </Catch>
          <section id="callback-output">{fallback(new Error('outside'))}</section>
        </>
      );
    });
    const result = await render(App);
    try {
      expect(result.container.querySelector('#async-fallback')?.textContent).toBe(
        'caught: render failed'
      );
      expect(result.container.querySelector('#callback-output')?.textContent).toBe(
        'caught: outside'
      );
    } finally {
      result.cleanup();
    }
  });

  it('renders an inline fallback containing async content', async () => {
    const App = component$(() => {
      const label = useSignal('caught');
      return (
        <Catch fallback$={(error) => <AsyncFallback label={label.value} message={error.message} />}>
          <Thrower />
        </Catch>
      );
    });
    const result = await render(App);
    try {
      expect(result.container.querySelector('#async-fallback')?.textContent).toBe(
        'caught: render failed'
      );
    } finally {
      result.cleanup();
    }
  });

  it('replaces a failed subtree and resumes an interactive fallback', async () => {
    const Fallback = component$<{ message: string }>(({ message }) => {
      const count = useSignal(0);
      return (
        <button id="fallback" onClick$={() => count.value++}>
          {message}: {count.value}
        </button>
      );
    });
    const App = component$(() => (
      <main>
        <Catch
          fallback$={$((error) => (
            <Fallback message={error.message} />
          ))}
        >
          <span id="discarded">partial</span>
          <Thrower />
        </Catch>
        <p id="sibling">alive</p>
      </main>
    ));
    const result = await render(App);
    try {
      expect(result.container.querySelector('#discarded')).toBeFalsy();
      expect(result.container.querySelector('#sibling')?.textContent).toBe('alive');
      expect(result.container.querySelector('#fallback')?.textContent).toBe('render failed: 0');
      await result.qwikLoader?.dispatch(result.container.querySelector('#fallback')!, 'click');
      expect(result.container.querySelector('#fallback')?.textContent).toBe('render failed: 1');
    } finally {
      result.cleanup();
    }
  });

  it('catches a later scalar render failure after resume', async () => {
    const App = component$(() => {
      const failed = useSignal(false);
      const value = useComputed$(() => {
        if (failed.value) {
          throw new Error('updated failure');
        }
        return 'ready';
      });
      return (
        <main>
          <button id="fail" onClick$={() => (failed.value = true)}>
            fail
          </button>
          <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
            <span id="content">{value.value}</span>
          </Catch>
        </main>
      );
    });
    const result = await render(App);
    try {
      expect(result.container.querySelector('#content')?.textContent).toBe('ready');
      await result.qwikLoader?.dispatch(result.container.querySelector('#fail')!, 'click');
      expect(result.container.querySelector('#content')).toBeFalsy();
      expect(result.container.querySelector('#fallback')?.textContent).toBe('updated failure');
    } finally {
      result.cleanup();
    }
  });

  it('escalates a throwing fallback to the outer boundary', async () => {
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="outer">{error.message}</p>}>
        <Catch
          fallback$={() => {
            throw new Error('fallback failed');
          }}
        >
          <Thrower />
        </Catch>
      </Catch>
    ));
    const result = await render(App);
    try {
      expect(result.container.querySelector('#outer')?.textContent).toBe('fallback failed');
    } finally {
      result.cleanup();
    }
  });

  it('catches the nearest projected boundary and keeps its sibling', async () => {
    const Wrapper = component$(() => (
      <section>
        <Slot />
      </section>
    ));
    const App = component$(() => (
      <Catch fallback$={() => <p id="outer">outer</p>}>
        <p id="alive">alive</p>
        <Wrapper>
          <Catch fallback$={(error) => <p id="inner">{error.message}</p>}>
            <Thrower />
          </Catch>
        </Wrapper>
      </Catch>
    ));
    const result = await render(App);
    try {
      expect(result.container.querySelector('#inner')?.textContent).toBe('render failed');
      expect(result.container.querySelector('#alive')?.textContent).toBe('alive');
      expect(result.container.querySelector('#outer')).toBeFalsy();
    } finally {
      result.cleanup();
    }
  });

  it('catches a later structural render failure', async () => {
    const App = component$(() => {
      const failed = useSignal(false);
      return (
        <main>
          <button id="fail" onClick$={() => (failed.value = true)}>
            fail
          </button>
          <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
            {failed.value ? <Thrower /> : <span id="content">ready</span>}
          </Catch>
        </main>
      );
    });
    const result = await render(App);
    try {
      await result.qwikLoader?.dispatch(result.container.querySelector('#fail')!, 'click');
      expect(result.container.querySelector('#content')).toBeFalsy();
      expect(result.container.querySelector('#fallback')?.textContent).toBe('render failed');
    } finally {
      result.cleanup();
    }
  });

  it('catches an async render rejection', async () => {
    const AsyncThrower = component$(async () => {
      await Promise.resolve();
      throw new Error('async failed');
      return null;
    });
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
        <span id="discarded">partial</span>
        <AsyncThrower />
      </Catch>
    ));
    const result = await render(App);
    try {
      expect(result.container.querySelector('#discarded')).toBeFalsy();
      expect(result.container.querySelector('#fallback')?.textContent).toBe('async failed');
    } finally {
      result.cleanup();
    }
  });
  it('catches a later collection render failure', async () => {
    const App = component$(() => {
      const rows = useSignal([false]);
      return (
        <main>
          <button id="fail" onClick$={() => (rows.value = [true])}>
            fail
          </button>
          <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
            {rows.value.map((failed) => (failed ? <Thrower /> : <span id="content">ready</span>))}
          </Catch>
        </main>
      );
    });
    const result = await render(App);
    try {
      await result.qwikLoader?.dispatch(result.container.querySelector('#fail')!, 'click');
      expect(result.container.querySelector('#content')).toBeFalsy();
      expect(result.container.querySelector('#fallback')?.textContent).toBe('render failed');
    } finally {
      result.cleanup();
    }
  });
});

describe(`${name}: Catch behavior`, () => {
  it('projects children when there is no error', async () => {
    const App = component$(() => (
      <Catch fallback$={() => <p id="fallback">caught</p>}>
        <p id="content">All good</p>
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#content')?.textContent).toBe('All good');
    expect(container.querySelector('#fallback')).toBeFalsy();
  });

  it('two throwing children in one boundary render a single fallback (first error wins)', async () => {
    const Thrower = component$((props: { message: string }) => {
      throw new Error(props.message);
      return null;
    });
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
        <Thrower message="first" />
        <Thrower message="second" />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelectorAll('#fallback')).toHaveLength(1);
    expect(container.querySelector('#fallback')?.textContent).toBe('first');
  });

  it('two adjacent boundaries that both throw each show their own fallback', async () => {
    const Thrower = component$(() => {
      throw new Error('boom');
      return null;
    });
    const App = component$(() => (
      <section>
        <Catch fallback$={() => <p id="first">first</p>}>
          <Thrower />
        </Catch>
        <Catch fallback$={() => <p id="second">second</p>}>
          <Thrower />
        </Catch>
      </section>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#first')?.textContent).toBe('first');
    expect(container.querySelector('#second')?.textContent).toBe('second');
  });

  it('the ORIGINAL error object propagates unchanged (not wrapped/projected)', async () => {
    const error = new Error('original');
    (globalThis as any).__mainOriginalError = error;
    onTestFinished(() => {
      delete (globalThis as any).__mainOriginalError;
    });
    const App = component$(() => {
      throw (globalThis as any).__mainOriginalError;
      return null;
    });
    await expect(render(App)).rejects.toBe(error);
  });

  it('an async component whose render rejects propagates and rejects the render', async () => {
    const App = component$(async () => {
      await Promise.resolve();
      throw new Error('async boom');
      return null;
    });
    await expect(render(App)).rejects.toThrow('async boom');
  });

  // like main: the client logs a boundary-less content error instead of rejecting the render
  it.runIf(name === 'ssrRender')(
    'a rejected promise child propagates and rejects the render',
    async () => {
      const App = component$(() => <p>{Promise.reject(new Error('child boom'))}</p>);
      await expect(render(App)).rejects.toThrow('child boom');
    }
  );

  it('a thrown non-Error class instance is caught', async () => {
    const Thrower = component$(() => {
      class ApplicationError {
        message = 'custom error';
      }
      throw new ApplicationError();
      return null;
    });
    const App = component$(() => (
      <Catch fallback$={() => <p id="fallback">caught</p>}>
        <Thrower />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('caught');
  });

  it('a throw of undefined during render reveals the fallback', async () => {
    const Thrower = component$(() => {
      throw undefined;
      return null;
    });
    const App = component$(() => (
      <Catch fallback$={() => <p id="fallback">caught</p>}>
        <Thrower />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('caught');
  });

  it('a useTask$ throw is caught by the nearest parent <Catch>', async () => {
    const Child = component$(() => {
      useTask$(() => {
        throw new Error('task boom');
      });
      return <p id="content">content</p>;
    });
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
        <Child />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('task boom');
    expect(container.querySelector('#content')).toBeFalsy();
  });

  it('an async useTask$ throw is caught by the nearest <Catch>', async () => {
    const Child = component$(() => {
      useTask$(async () => {
        await Promise.resolve();
        throw new Error('async task boom');
      });
      return <p id="content">content</p>;
    });
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
        <Child />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('async task boom');
    expect(container.querySelector('#content')).toBeFalsy();
  });

  it('a useVisibleTask$ throw is caught by the nearest parent <Catch>', async () => {
    const Child = component$(() => {
      useVisibleTask$(() => {
        throw new Error('visible boom');
      });
      return <button id="content">content</button>;
    });
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
        <Child />
      </Catch>
    ));
    const { container, cleanup, qwikLoader } = await render(App);
    onTestFinished(cleanup);
    await qwikLoader!.dispatch(container.querySelector('#content')!, 'qvisible');
    expect(container.querySelector('#fallback')?.textContent).toBe('visible boom');
    expect(container.querySelector('#content')).toBeFalsy();
  });

  it.each(['branch', 'row'] as const)(
    'catches an event handler error under a boundary inside a %s',
    async (mode) => {
      const Child = component$(() => (
        <button
          id="content"
          onClick$={() => {
            throw new Error('event failed');
          }}
        >
          throw
        </button>
      ));
      const App = component$<{ mode: string }>(({ mode }) => {
        const show = useSignal(true);
        const rows = useSignal(['a']);
        return (
          <div>
            {mode === 'branch' && show.value && (
              <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
                <Child />
              </Catch>
            )}
            {mode === 'row' &&
              rows.value.map((row) => (
                <section key={row}>
                  <Catch fallback$={(error) => <p id="fallback">{error.message}</p>}>
                    <Child />
                  </Catch>
                </section>
              ))}
          </div>
        );
      });
      const { container, cleanup, qwikLoader } = await render(App, { props: { mode } });
      onTestFinished(cleanup);
      await qwikLoader!.dispatch(container.querySelector('#content')!, 'click');
      expect(container.querySelector('#fallback')?.textContent).toBe('event failed');
      expect(container.querySelector('#content')).toBeFalsy();
    }
  );

  it('an event handler throwing a revoked Proxy still renders the fallback', async () => {
    const Child = component$(() => (
      <button
        id="content"
        onClick$={() => {
          const { proxy, revoke } = Proxy.revocable({}, {});
          revoke();
          throw proxy;
        }}
      >
        throw
      </button>
    ));
    const App = component$(() => (
      <Catch fallback$={() => <p id="fallback">caught</p>}>
        <Child />
      </Catch>
    ));
    const { container, cleanup, qwikLoader } = await render(App);
    onTestFinished(cleanup);
    await qwikLoader!.dispatch(container.querySelector('#content')!, 'click');
    expect(container.querySelector('#fallback')?.textContent).toBe('caught');
    expect(container.querySelector('#content')).toBeFalsy();
  });
});

describe(`${name}: error handling`, () => {
  it('keeps updating a sibling after an uncaught client render error', async () => {
    const Crasher = component$(() => {
      throw new Error('boom');
      return null;
    });
    const Counter = component$((props: { count: Signal<number> }) => (
      <button onClick$={() => props.count.value++}>{props.count.value}</button>
    ));
    const App = component$(() => {
      const count = useSignal(0);
      return (
        <>
          <Counter count={count} />
          {count.value === 1 && <Crasher />}
        </>
      );
    });
    const { container, cleanup, qwikLoader } = await render(App);
    onTestFinished(cleanup);
    const button = container.querySelector('button')!;
    expect(button.textContent).toBe('0');
    try {
      await qwikLoader!.dispatch(button, 'click');
    } catch (error) {
      expect((error as Error).message).toContain('boom');
    }
    await qwikLoader!.dispatch(button, 'click');
    expect(button.textContent).toBe('2');
  });
});

type CatchReport = {
  message: string;
  cause?: unknown;
  phase: string;
  boundaryId: unknown;
  digest: unknown;
};
const catchReports = () => ((globalThis as any).__catchReports ??= []) as CatchReport[];
const report = (error: Error, info: { phase: string; boundaryId: string; digest: string }) => {
  catchReports().push({ message: error.message, cause: error.cause, ...info });
};

describe(`${name}: Catch onError$`, () => {
  const resetReports = () => {
    (globalThis as any).__catchReports = [];
    (globalThis as any).__catchReport = report;
    (globalThis as any).__catchRenders = 0;
    onTestFinished(() => {
      delete (globalThis as any).__catchReports;
      delete (globalThis as any).__catchReport;
      delete (globalThis as any).__catchRenders;
    });
  };

  it('reports a render error once, with the error and its boundary', async () => {
    resetReports();
    const App = component$(() => (
      <Catch
        fallback$={(error) => <p id="fallback">{error.message}</p>}
        onError$={(error, info) => (globalThis as any).__catchReport(error, info)}
      >
        <Thrower />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('render failed');
    expect(catchReports()).toEqual([
      {
        message: 'render failed',
        cause: undefined,
        phase: 'render',
        boundaryId: expect.any(String),
        digest: expect.stringMatching(/./),
      },
    ]);
  });

  it('reports an event handler error after resume without rerunning the component', async () => {
    resetReports();
    const Child = component$(() => (
      <button
        id="content"
        onClick$={() => {
          throw new Error('event failed');
        }}
      >
        throw
      </button>
    ));
    const App = component$(() => {
      (globalThis as any).__catchRenders++;
      return (
        <Catch
          fallback$={(error) => <p id="fallback">{error.message}</p>}
          onError$={$((error, info) => (globalThis as any).__catchReport(error, info))}
        >
          <Child />
        </Catch>
      );
    });
    const { container, cleanup, qwikLoader } = await render(App);
    onTestFinished(cleanup);
    expect(catchReports()).toEqual([]);
    await qwikLoader!.dispatch(container.querySelector('#content')!, 'click');
    expect(container.querySelector('#fallback')?.textContent).toBe('event failed');
    expect(catchReports()).toMatchObject([{ message: 'event failed', phase: 'event' }]);
    // A resumed boundary reports the range id the server wrote into its marker.
    const { boundaryId } = catchReports()[0];
    if (name === 'ssrRender') {
      expect(container.innerHTML).toContain(`<!--d=${boundaryId}-->`);
    } else {
      // A boundary first rendered on the client has no marker, so it has no id.
      expect(boundaryId).toBe('');
    }
    expect((globalThis as any).__catchRenders).toBe(1);
  });

  it('reports a task error with the hook phase', async () => {
    resetReports();
    const Child = component$(() => {
      useTask$(() => {
        throw new Error('task boom');
      });
      return <p id="content">content</p>;
    });
    const onError = $((error: Error, info: any) => (globalThis as any).__catchReport(error, info));
    const App = component$(() => (
      <Catch fallback$={(error) => <p id="fallback">{error.message}</p>} onError$={onError}>
        <Child />
      </Catch>
    ));
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('task boom');
    expect(catchReports()).toMatchObject([{ message: 'task boom', phase: 'hook' }]);
  });

  it('wraps a non-Error throw and keeps the thrown value as its cause', async () => {
    resetReports();
    const RawThrower = component$(() => {
      throw { code: 401 };
      return null;
    });
    const App = component$(() => {
      function reportError(error: Error, info: any) {
        (globalThis as any).__catchReport(error, info);
      }
      return (
        <Catch fallback$={() => <p id="fallback">caught</p>} onError$={reportError}>
          <RawThrower />
        </Catch>
      );
    });
    const { container, cleanup } = await render(App);
    onTestFinished(cleanup);
    expect(container.querySelector('#fallback')?.textContent).toBe('caught');
    expect(catchReports()).toMatchObject([
      { message: '[object Object]', cause: { code: 401 }, phase: 'render' },
    ]);
  });

  it('reports once per catch and not on a reset', async () => {
    resetReports();
    const ThrowsOnOddRuns = component$(() => {
      const run = ++(globalThis as any).__catchRenders;
      if (run % 2 === 1) {
        throw new Error(`render ${run}`);
      }
      return (
        <button
          id="content"
          onClick$={() => {
            throw new Error('event failed');
          }}
        >
          throw
        </button>
      );
    });
    const App = component$(() => (
      <Catch
        fallback$={(error, reset) => (
          <button id="retry" onClick$={() => reset()}>
            {error.message}
          </button>
        )}
        onError$={(error, info) => (globalThis as any).__catchReport(error, info)}
      >
        <ThrowsOnOddRuns />
      </Catch>
    ));
    const { container, cleanup, qwikLoader } = await render(App);
    onTestFinished(cleanup);
    const click = (selector: string) =>
      qwikLoader!.dispatch(container.querySelector(selector)!, 'click');
    expect(container.querySelector('#retry')?.textContent).toBe('render 1');
    expect(catchReports()).toHaveLength(1);

    await click('#retry');
    expect(container.querySelector('#content')).toBeTruthy();
    expect(catchReports()).toHaveLength(1);

    await click('#content');
    expect(container.querySelector('#retry')?.textContent).toBe('event failed');
    expect(catchReports()).toMatchObject([
      { message: 'render 1', phase: 'render' },
      { message: 'event failed', phase: 'event' },
    ]);
    expect(catchReports()[1].boundaryId).toBe(catchReports()[0].boundaryId);
  });

  it.each(['throwing', 'rejecting'] as const)(
    'a %s onError$ neither breaks the fallback nor reaches the outer boundary',
    async (kind) => {
      resetReports();
      const App = component$<{ kind: string }>(({ kind }) => (
        <Catch fallback$={() => <p id="outer">outer</p>}>
          <Catch
            fallback$={(error) => <p id="fallback">{error.message}</p>}
            onError$={(error, info) => {
              (globalThis as any).__catchReport(error, info);
              if (kind === 'throwing') {
                throw new Error('onError failed');
              }
              return Promise.reject(new Error('onError failed'));
            }}
          >
            <Thrower />
          </Catch>
        </Catch>
      ));
      const { container, cleanup } = await render(App, { props: { kind } });
      onTestFinished(cleanup);
      await Promise.resolve();
      expect(container.querySelector('#fallback')?.textContent).toBe('render failed');
      expect(container.querySelector('#outer')).toBeFalsy();
      expect(catchReports()).toHaveLength(1);
    }
  );
});

/** Render counters shared by the server and client halves of a resumed render. */
const resetRuns = () => ((globalThis as any).__resetRuns ??= {}) as Record<string, number>;
const countRun = (key: string) => (resetRuns()[key] = (resetRuns()[key] ?? 0) + 1);

const ResetFlake = component$(() => {
  if (countRun('flake') === 1) {
    throw new Error('boom');
  }
  return <div id="ok">ok</div>;
});
const ResetToggle = component$(() => {
  const run = countRun('toggle');
  if (run % 2 === 1) {
    throw new Error(`boom-${run}`);
  }
  return (
    <button
      id="alive"
      onClick$={() => {
        throw new Error(`boom-${countRun('toggle')}`);
      }}
    >
      alive
    </button>
  );
});
const PersistentThrower = component$(() => {
  countRun('persistent');
  throw new Error('persistent');
  return null;
});
const resetFallback = $((e: Error, reset: QRL<() => void>) => (
  <button id="retry" onClick$={() => reset()}>
    caught: {e.message}
  </button>
));
const ResetBoundary = component$(() => (
  <main>
    <Catch fallback$={resetFallback}>
      <Slot />
    </Catch>
  </main>
));

describe(`${name}: Catch reset`, () => {
  beforeEach(() => {
    (globalThis as any).__resetRuns = {};
    onTestFinished(() => {
      delete (globalThis as any).__resetRuns;
    });
  });

  function drive(result: Awaited<ReturnType<typeof render>>) {
    onTestFinished(result.cleanup);
    const query = (selector: string) => result.container.querySelector(selector);
    const click = (selector: string) => result.qwikLoader!.dispatch(query(selector)!, 'click');
    return { query, click, flush: result.flush, html: result.html };
  }

  it('re-executes a flaky child and recovers', async () => {
    const App = component$(() => (
      <main>
        <Catch fallback$={resetFallback}>
          <ResetFlake />
        </Catch>
      </main>
    ));
    const { query, click } = drive(await render(App));
    expect(query('#retry')?.textContent).toBe('caught: boom');
    expect(query('#ok')).toBeFalsy();
    await click('#retry');
    expect(query('#ok')?.textContent).toBe('ok');
    expect(query('#retry')).toBeFalsy();
  });

  it('a still-throwing child shows the fallback again without looping', async () => {
    const App = component$(() => (
      <main>
        <Catch fallback$={resetFallback}>
          <PersistentThrower />
        </Catch>
      </main>
    ));
    const { query, click } = drive(await render(App));
    expect(resetRuns().persistent).toBe(1);
    await click('#retry');
    expect(query('#retry')?.textContent).toBe('caught: persistent');
    expect(resetRuns().persistent).toBe(2);
    await click('#retry');
    expect(query('#retry')?.textContent).toBe('caught: persistent');
    expect(resetRuns().persistent).toBe(3);
  });

  it('recovers a child that throws on odd runs', async () => {
    const App = component$(() => (
      <main>
        <Catch fallback$={resetFallback}>
          <ResetToggle />
        </Catch>
      </main>
    ));
    const { query, click } = drive(await render(App));
    expect(query('#retry')?.textContent).toBe('caught: boom-1');
    await click('#retry');
    expect(query('#alive')).toBeTruthy();
  });

  it('a boundary healthy on the server resets after a client error', async () => {
    const Healthy = component$(() => (
      <button
        id="target"
        onClick$={() => {
          throw new Error('client boom');
        }}
      >
        x
      </button>
    ));
    const App = component$(() => (
      <main>
        <Catch fallback$={resetFallback}>
          <Healthy />
        </Catch>
      </main>
    ));
    const { query, click } = drive(await render(App));
    expect(query('#target')).toBeTruthy();
    await click('#target');
    expect(query('#retry')?.textContent).toBe('caught: client boom');
    await click('#retry');
    expect(query('#target')).toBeTruthy();
    expect(query('#retry')).toBeFalsy();
  });

  it('a second error after a recovery shows its message and a second reset recovers', async () => {
    const App = component$(() => (
      <main>
        <Catch fallback$={resetFallback}>
          <ResetToggle />
        </Catch>
      </main>
    ));
    const { query, click } = drive(await render(App));
    expect(query('#retry')?.textContent).toBe('caught: boom-1');
    await click('#retry');
    expect(query('#alive')).toBeTruthy();
    await click('#alive');
    expect(query('#retry')?.textContent).toBe('caught: boom-3');
    await click('#retry');
    expect(query('#alive')).toBeTruthy();
    expect(query('#retry')).toBeFalsy();
  });

  it('reset works wrapped in a handler and as the handler itself', async () => {
    const bothFallback = $((e: Error, reset: QRL<() => void>) => (
      <>
        <button id="retry" onClick$={() => reset()}>
          caught: {e.message}
        </button>
        <button id="retry-direct" onClick$={reset}>
          direct
        </button>
      </>
    ));
    const App = component$(() => (
      <main>
        <Catch fallback$={bothFallback}>
          <ResetToggle />
        </Catch>
      </main>
    ));
    const { query, click } = drive(await render(App));
    // After resume this first reset is server-made and dispatched by qwikloader itself.
    await click('#retry-direct');
    expect(query('#alive')).toBeTruthy();
    await click('#alive');
    expect(query('#retry')?.textContent).toBe('caught: boom-3');
    await click('#retry');
    expect(query('#alive')).toBeTruthy();
    expect(query('#retry')).toBeFalsy();
  });

  describe('nested boundaries', () => {
    const innerResetFallback = $((e: Error, reset: QRL<() => void>) => (
      <button id="retry-inner" onClick$={() => reset()}>
        caught: {e.message}
      </button>
    ));
    const outerFallback = $((e: Error) => <p id="fb-outer">outer: {e.message}</p>);

    it('after a server-side error: reset on a nested inner boundary re-executes its children, outer intact', async () => {
      const App = component$(() => (
        <main>
          <Catch fallback$={outerFallback}>
            <div id="outer-sibling">outer sibling</div>
            <Catch fallback$={innerResetFallback}>
              <ResetFlake />
            </Catch>
          </Catch>
        </main>
      ));
      const { query, click } = drive(await render(App));
      expect(query('#retry-inner')).toBeTruthy();
      expect(query('#ok')).toBeFalsy();
      expect(query('#outer-sibling')).toBeTruthy();
      await click('#retry-inner');
      expect(query('#ok')?.textContent).toBe('ok');
      expect(query('#retry-inner')).toBeFalsy();
      expect(query('#fb-outer')).toBeFalsy();
      expect(query('#outer-sibling')).toBeTruthy();
    });

    const outerResetFallback = $((e: Error, reset: QRL<() => void>) => (
      <button id="retry-outer" onClick$={() => reset()}>
        outer: {e.message}
      </button>
    ));
    const escalatingFallback = $(() => {
      if (countRun('innerFallback') === 1) {
        throw new Error('inner fallback boom');
      }
      return <p id="fb-inner">inner recovered</p>;
    });

    it('reset after escalation: the outer boundary resets and re-attempts the whole subtree', async () => {
      const App = component$(() => (
        <Catch fallback$={outerResetFallback}>
          <Catch fallback$={escalatingFallback}>
            <PersistentThrower />
          </Catch>
        </Catch>
      ));
      const { query, click } = drive(await render(App));
      expect(query('#retry-outer')?.textContent).toBe('outer: inner fallback boom');
      await click('#retry-outer');
      expect(query('#fb-inner')?.textContent).toBe('inner recovered');
      expect(query('#retry-outer')).toBeFalsy();
    });

    describe('reset inside the outer fallback', () => {
      const NestedFlake = component$(() => {
        if (countRun('nestedFlake') === 1) {
          throw new Error('inner-boom');
        }
        return <div id="ssr-inner-ok">inner ok</div>;
      });

      it('after a server-side error: re-derives the outer and recovers the inner', async () => {
        const App = component$(() => (
          <main>
            <Catch
              fallback$={(e) => (
                <>
                  <p id="ssr-outer-fb">outer: {e.message}</p>
                  <Catch fallback$={innerResetFallback}>
                    <NestedFlake />
                  </Catch>
                </>
              )}
            >
              <PersistentThrower />
            </Catch>
          </main>
        ));
        const { query, click } = drive(await render(App));
        expect(query('#ssr-outer-fb')).toBeTruthy();
        expect(query('#retry-inner')).toBeTruthy();
        expect(query('#ssr-inner-ok')).toBeFalsy();
        await click('#retry-inner');
        expect(query('#ssr-outer-fb')).toBeTruthy();
        expect(query('#ssr-inner-ok')?.textContent).toBe('inner ok');
        expect(query('#retry-inner')).toBeFalsy();
      });

      const OuterOnce = component$(() => {
        if (countRun('outerOnce') === 1) {
          throw new Error('outer-boom');
        }
        return <div id="outer-child-ok">outer child ok</div>;
      });
      const nestedOuterFallback = $((e: Error) => (
        <>
          <p id="outer-fb">outer: {e.message}</p>
          <Catch fallback$={innerResetFallback}>
            <ResetFlake />
          </Catch>
        </>
      ));

      it('after a client-side error: re-executes its child, outer intact', async () => {
        const App = component$(() => (
          <main>
            <Catch fallback$={nestedOuterFallback}>
              <OuterOnce />
            </Catch>
          </main>
        ));
        const { query, click } = drive(await render(App));
        expect(query('#outer-fb')).toBeTruthy();
        expect(query('#retry-inner')).toBeTruthy();
        expect(query('#ok')).toBeFalsy();
        await click('#retry-inner');
        expect(query('#ok')?.textContent).toBe('ok');
        expect(query('#retry-inner')).toBeFalsy();
        expect(query('#outer-fb')).toBeTruthy();
      });
    });
  });

  it('through a Slot wrapper re-executes the projected children', async () => {
    const App = component$(() => (
      <ResetBoundary>
        <ResetFlake />
      </ResetBoundary>
    ));
    const { query, click } = drive(await render(App));
    expect(query('#retry')).toBeTruthy();
    await click('#retry');
    expect(query('#ok')?.textContent).toBe('ok');
    expect(resetRuns().flake).toBe(2);
    expect(query('#retry')).toBeFalsy();
  });

  describe('projected children', () => {
    const Counter = component$((props: { id: string }) => {
      const count = useSignal(0);
      return (
        <button id={props.id} onClick$={() => count.value++}>
          {count.value}
        </button>
      );
    });
    const ThrowsOnClick = component$(() => (
      <button
        id="throw"
        onClick$={() => {
          throw new Error('clicked');
        }}
      >
        throw
      </button>
    ));

    it('reset gives projected and inline children the same fresh state', async () => {
      const App = component$(() => (
        <>
          <section id="inline">
            <Catch fallback$={resetFallback}>
              <Counter id="count" />
              <ThrowsOnClick />
            </Catch>
          </section>
          <section id="projected">
            <ResetBoundary>
              <Counter id="count" />
              <ThrowsOnClick />
            </ResetBoundary>
          </section>
        </>
      ));
      const { query, click } = drive(await render(App));
      const forms = ['#inline', '#projected'];
      for (let i = 0; i < forms.length; i++) {
        const form = forms[i];
        await click(`${form} #count`);
        expect(query(`${form} #count`)?.textContent).toBe('1');
        await click(`${form} #throw`);
        expect(query(`${form} #retry`)?.textContent).toBe('caught: clicked');
        await click(`${form} #retry`);
        expect(query(`${form} #count`)?.textContent).toBe('0');
        expect(query(`${form} #throw`)).toBeTruthy();
      }
    });

    const SplitBoundary = component$(() => (
      <>
        <div id="outside">
          <Slot name="outside" />
        </div>
        <Catch fallback$={resetFallback}>
          <Slot />
        </Catch>
      </>
    ));

    it('keeps the state of a projection shown outside the boundary that resets', async () => {
      const App = component$(() => (
        <SplitBoundary>
          <Counter q:slot="outside" id="outer-count" />
          <Counter id="count" />
          <ThrowsOnClick />
        </SplitBoundary>
      ));
      const { query, click } = drive(await render(App));
      await click('#outer-count');
      await click('#count');
      expect(query('#outer-count')?.textContent).toBe('1');
      expect(query('#count')?.textContent).toBe('1');
      await click('#throw');
      await click('#retry');
      expect(query('#outer-count')?.textContent).toBe('1');
      expect(query('#count')?.textContent).toBe('0');
    });

    const InnerBoundary = component$(() => (
      <Catch fallback$={innerResetFallback}>
        <Slot />
      </Catch>
    ));
    const innerResetFallback = $((e: Error, reset: QRL<() => void>) => (
      <button id="retry-inner" onClick$={() => reset()}>
        caught: {e.message}
      </button>
    ));

    it('an inner reset keeps the projections only the outer boundary shows', async () => {
      const App = component$(() => (
        <ResetBoundary>
          <Counter id="outer-count" />
          <InnerBoundary>
            <Counter id="count" />
            <ThrowsOnClick />
          </InnerBoundary>
        </ResetBoundary>
      ));
      const { query, click } = drive(await render(App));
      await click('#outer-count');
      await click('#count');
      expect(query('#outer-count')?.textContent).toBe('1');
      expect(query('#count')?.textContent).toBe('1');
      await click('#throw');
      expect(query('#retry')).toBeFalsy();
      await click('#retry-inner');
      expect(query('#outer-count')?.textContent).toBe('1');
      expect(query('#count')?.textContent).toBe('0');
    });

    const NamedBoundary = component$(() => (
      <Catch fallback$={resetFallback}>
        <Slot name="body" />
      </Catch>
    ));

    it('re-executes a named slot inside the boundary', async () => {
      const App = component$(() => (
        <NamedBoundary>
          <ResetFlake q:slot="body" />
        </NamedBoundary>
      ));
      const { query, click } = drive(await render(App));
      expect(query('#retry')?.textContent).toBe('caught: boom');
      await click('#retry');
      expect(query('#ok')?.textContent).toBe('ok');
      expect(resetRuns().flake).toBe(2);
    });
  });

  const ThrowsOnce = component$(() => {
    if (countRun('throwsOnce') === 1) {
      throw new Error('boom');
    }
    return null;
  });
  const ProjectedRun = component$(() => <p id="projected">run {countRun('projected')}</p>);
  const SlotBeforeThrower = component$(() => (
    <Catch fallback$={resetFallback}>
      <Slot />
      <ThrowsOnce />
    </Catch>
  ));

  it('re-executes a projection the failed render had already shown', async () => {
    const App = component$(() => (
      <SlotBeforeThrower>
        <ProjectedRun />
      </SlotBeforeThrower>
    ));
    const { query, click } = drive(await render(App));
    expect(query('#retry')).toBeTruthy();
    const runsBeforeReset = resetRuns().projected ?? 0;
    await click('#retry');
    expect(query('#projected')?.textContent).toBe(`run ${runsBeforeReset + 1}`);
  });

  const SecretProjected = component$((props: { token: string }) => {
    const derived = useSignal(`COMPUTED_${props.token.length}`);
    return <p id="secret-projected">{derived.value}</p>;
  });
  const devAfterServerFallback = $((e: Error, reset: QRL<() => void>) => {
    // The resume harness serializes QRLs only in dev; the server render before this stays production.
    (globalThis as any).__catchToDev();
    return (
      <button id="retry" onClick$={() => reset()}>
        caught: {e.message}
      </button>
    );
  });
  const ProductionSlotBoundary = component$(() => (
    <Catch fallback$={devAfterServerFallback}>
      <Slot />
      <ThrowsOnce />
    </Catch>
  ));

  it.runIf(name === 'ssrRender')(
    'publishes a discarded projection with its inputs, without what its server render computed',
    async () => {
      build.isDev = false;
      (globalThis as any).__catchToDev = () => (build.isDev = true);
      onTestFinished(() => {
        build.isDev = true;
        delete (globalThis as any).__catchToDev;
      });
      const App = component$(() => {
        const token = useSignal('INPUT_5d2e');
        return (
          <ProductionSlotBoundary>
            <SecretProjected token={token.value} />
          </ProductionSlotBoundary>
        );
      });
      const { query, click, html } = drive(await render(App));
      expect(query('#retry')?.textContent).toBe('caught: An error occurred');
      expect(html).toContain('INPUT_5d2e');
      expect(html).not.toContain('COMPUTED_');
      await click('#retry');
      expect(query('#secret-projected')?.textContent).toBe('COMPUTED_10');
    }
  );

  const WrapperProjector = component$(() => (
    <div data-wrapper="">
      <Slot />
    </div>
  ));

  // On the client this Pending is still waiting when `render` resolves, so the row needs a server error.
  it.skipIf(name === 'csrRender')(
    'inside a Pending and a Slot wrapper re-executes the children',
    async () => {
      const App = component$(() => (
        <Pending fallback$={(() => <span id="skel">loading</span>) as any}>
          <WrapperProjector>
            <Catch fallback$={resetFallback}>
              <ResetFlake />
            </Catch>
          </WrapperProjector>
        </Pending>
      ));
      const { query, click } = drive(await render(App));
      expect(query('#retry')).toBeTruthy();
      expect(query('#ok')).toBeFalsy();
      await click('#retry');
      expect(query('#ok')?.textContent).toBe('ok');
      expect(query('#retry')).toBeFalsy();
    }
  );

  it('a Catch first rendered on the client inside a Pending resets', async () => {
    const App = component$(() => {
      const shown = useSignal(false);
      return (
        <>
          <button id="show" onClick$={() => (shown.value = true)}>
            show
          </button>
          {shown.value && (
            <Pending fallback$={(() => <span id="skel">loading</span>) as any}>
              <Catch fallback$={resetFallback}>
                <ResetFlake />
              </Catch>
            </Pending>
          )}
        </>
      );
    });
    const { query, click, flush } = drive(await render(App));
    expect(query('#retry')).toBeFalsy();
    await click('#show');
    // A client Pending can settle after the click's scheduler drain, which nothing flushes again.
    await expect
      .poll(async () => {
        await flush();
        return query('#retry')?.textContent;
      })
      .toBe('caught: boom');
    await click('#retry');
    expect(query('#ok')?.textContent).toBe('ok');
    expect(query('#retry')).toBeFalsy();
  });
});
