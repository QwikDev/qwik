import {
  $,
  Catch,
  Fragment as Component,
  Fragment,
  Fragment as InlineComponent,
  Pending,
  Resource,
  Fragment as Signal,
  component$,
  useComputed$,
  useResource$,
  useSignal,
  useStore,
  type ResourceReturn,
} from '@qwik.dev/core';
import { domRender, ssrRenderToDom, trigger, waitForDrain } from '@qwik.dev/core/testing';
import { describe, expect, it } from 'vitest';
import { delay } from '../shared/utils/promises';

const debug = false; //true;
Error.stackTraceLimit = 100;

export function mutable(value: any) {
  return value;
}

const caseA = () => ({ name: 'Case A', featured: true });
export const resourceCache = { a: caseA(), b: { name: 'Case B' } };

const ResourceCase = component$((props: { entry: { name: string; featured?: boolean } }) => (
  <output>
    {props.entry.name}
    {props.entry.featured ? ' (featured)' : ''}
  </output>
));

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: useResource', ({ render }) => {
  it('should execute resource task', async () => {
    const TestCmp = component$(() => {
      const rsrc = useResource$(() => 'RESOURCE_VALUE');
      return (
        <div>
          <Resource value={rsrc} onResolved={(v) => <span>{v}</span>} />
        </div>
      );
    });

    const { vNode } = await render(<TestCmp />, { debug });
    const result = <span>RESOURCE_VALUE</span>;
    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <InlineComponent>{result}</InlineComponent>
        </div>
      </Component>
    );
  });

  it('should update resource task', async () => {
    const TestCmp = component$(() => {
      const count = useSignal(0);
      const rsrc = useResource$<number>(async ({ track }) => {
        return track(count);
      });
      return (
        <button onClick$={() => count.value++}>
          <Resource value={rsrc} onResolved={(v) => <span>{v}</span>} />
        </button>
      );
    });

    const { vNode, container } = await render(<TestCmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <button>
          <InlineComponent ssr-required>
            <span>0</span>
          </InlineComponent>
        </button>
      </Component>
    );
    await trigger(container.element, 'button', 'click');
    await waitForDrain(container);
    await waitForDrain(container);
    await waitForDrain(container);
    await waitForDrain(container);
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <button>
          <InlineComponent ssr-required>
            <span>1</span>
          </InlineComponent>
        </button>
      </Component>
    );
  });

  it('should show loading state', async () => {
    (global as any)._resDelay = () =>
      new Promise<void>((res) => ((global as any)._resDelay.resolve = res));
    const ResourceCmp = component$(() => {
      const count = useSignal(0);
      const rsrc = useResource$(async ({ track }) => {
        const value = track(() => count.value);
        if (count.value === 1) {
          await (global as any)._resDelay();
        }
        return value;
      });
      return (
        <button onClick$={() => count.value++}>
          <Resource value={rsrc} onResolved={(v) => <span>{v}</span>} onPending={() => '...'} />
        </button>
      );
    });

    const { vNode, container } = await render(<ResourceCmp />, { debug });

    if (render === domRender) {
      expect(vNode).toMatchVDOM(
        <Component>
          <button>
            <InlineComponent>...</InlineComponent>
          </button>
        </Component>
      );
      await waitForDrain(container);
    }
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <button>
          <InlineComponent ssr-required>
            <span>0</span>
          </InlineComponent>
        </button>
      </Component>
    );

    await trigger(container.element, 'button', 'click');
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <button>
          <InlineComponent ssr-required>...</InlineComponent>
        </button>
      </Component>
    );

    await (global as any)._resDelay.resolve();
    // Give the resource a tick to resolve
    await waitForDrain(container);
    await waitForDrain(container);

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <button>
          <InlineComponent ssr-required>
            <span>1</span>
          </InlineComponent>
        </button>
      </Component>
    );
    (global as any)._resDelay = undefined;
  });

  it('should immediately increment button count', async () => {
    (global as any).delay = () => new Promise<void>((res) => ((global as any).delay.resolve = res));
    const ResourceCmp = component$(() => {
      const count = useSignal(0);
      const resource = useResource$<number>(async ({ track }) => {
        track(count);
        const value = count.value;
        if (count.value >= 1) {
          await (global as any).delay();
        }
        return value;
      });

      return (
        <>
          <button onClick$={() => count.value++}>{count.value}</button>
          <Resource value={resource} onResolved={(data) => <div>{data}</div>} />
        </>
      );
    });

    const { vNode, container } = await render(<ResourceCmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <button>
            <Signal ssr-required>0</Signal>
          </button>
          <InlineComponent ssr-required>
            <div>0</div>
          </InlineComponent>
        </Fragment>
      </Component>
    );
    await trigger(container.element, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <button>
            <Signal ssr-required>1</Signal>
          </button>
          <InlineComponent ssr-required>
            <div>0</div>
          </InlineComponent>
        </Fragment>
      </Component>
    );
    await (global as any).delay.resolve();
    // let the resource completion chain schedule the render before draining
    await new Promise((resolve) => setTimeout(resolve, 0));
    await waitForDrain(container);

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <button>
            <Signal ssr-required>1</Signal>
          </button>
          <InlineComponent ssr-required>
            <div>1</div>
          </InlineComponent>
        </Fragment>
      </Component>
    );
    (global as any).delay = undefined;
  });

  it('should handle multiple the same resource tasks', async () => {
    (global as any).delay = () => new Promise<void>((res) => ((global as any).delay.resolve = res));

    const ResourceRaceCondition = component$(() => {
      const count = useSignal(0);
      const resource = useResource$<number>(async ({ track }) => {
        track(count);
        const value = count.value;
        if (count.value === 1) {
          await (global as any).delay();
        }
        return value;
      });

      return (
        <>
          <button onClick$={() => count.value++}>{count.value}</button>
          <Resource value={resource} onResolved={(data) => <div>{data}</div>} />
        </>
      );
    });

    const { vNode, container } = await render(<ResourceRaceCondition />, { debug });
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <button>
            <Signal ssr-required>0</Signal>
          </button>
          <InlineComponent ssr-required>
            <div>0</div>
          </InlineComponent>
        </Fragment>
      </Component>
    );
    // click twice
    await trigger(container.element, 'button', 'click');
    await trigger(container.element, 'button', 'click');
    await (global as any).delay.resolve();

    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <button>
            <Signal ssr-required>2</Signal>
          </button>
          <InlineComponent ssr-required>
            <div>2</div>
          </InlineComponent>
        </Fragment>
      </Component>
    );
  });

  it('should render component on resolved', async () => {
    const MyButton = component$(() => {
      return <div></div>;
    });

    const Cmp = component$(() => {
      const text = useSignal('');

      const textResource = useResource$(async (ctx) => {
        return ctx.track(() => text.value);
      });

      return (
        <>
          <Resource
            value={textResource}
            onResolved={() => (
              <>
                <MyButton />
              </>
            )}
          />
        </>
      );
    });

    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <Fragment>
          <InlineComponent>
            <Fragment>
              <Component>
                <div></div>
              </Component>
            </Fragment>
          </InlineComponent>
        </Fragment>
      </Component>
    );
  });

  it('should update elements correctly inside onResolved fn', async () => {
    const ResourceCmp = component$(() => {
      const count = useSignal(0);
      const resource = useResource$<number>(async ({ track }) => {
        track(count);
        return count.value + 10;
      });

      return (
        <>
          <button onClick$={() => count.value++}>{count.value}</button>
          <Resource
            value={resource}
            // uncomment to test pending WORKING and test pass
            // onPending={() => <p>Loading..</p>}
            onRejected={() => <p>error ...</p>}
            onResolved={(data) => (
              <>
                <div>{data}</div>
                <input value={data} />
              </>
            )}
          />
        </>
      );
    });

    const { vNode, container } = await render(<ResourceCmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <Fragment ssr-required>
          <button>
            <Signal ssr-required>0</Signal>
          </button>
          <InlineComponent ssr-required>
            <Fragment ssr-required>
              <div>10</div>
              <input value="10" />
            </Fragment>
          </InlineComponent>
        </Fragment>
      </Component>
    );
    await trigger(container.element, 'button', 'click');
    await expect
      .poll(() => vNode)
      .toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button>
              <Signal ssr-required>1</Signal>
            </button>
            <InlineComponent ssr-required>
              <Fragment ssr-required>
                <div>11</div>
                <input value="11" />
              </Fragment>
            </InlineComponent>
          </Fragment>
        </Component>
      );
  });

  it('should track subscription', async () => {
    const Results = component$((props: { result: ResourceReturn<number> }) => {
      const state = useStore({
        count: 0,
      });
      return (
        <div>
          <Resource
            value={props.result}
            onResolved={(number) => {
              return (
                <>
                  <div>resource 1 is {number}</div>
                  <button onClick$={() => state.count++}>
                    count is {mutable(state.count + 0)}
                  </button>
                </>
              );
            }}
          />
        </div>
      );
    });

    const ResourceApp = component$(() => {
      const resource = useResource$<number>(() => {
        return 0;
      });

      return <Results result={resource} />;
    });

    const { vNode, document } = await render(<ResourceApp />, { debug });
    expect(vNode).toMatchVDOM(
      <InlineComponent>
        <InlineComponent>
          <div>
            <InlineComponent>
              <Fragment>
                <div>
                  {'resource 1 is '}
                  {'0'}
                </div>
                <button>{'count is '}0</button>
              </Fragment>
            </InlineComponent>
          </div>
        </InlineComponent>
      </InlineComponent>
    );

    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component>
        <Component>
          <div>
            <InlineComponent ssr-required>
              <Fragment ssr-required>
                <div>
                  {'resource 1 is '}
                  {'0'}
                </div>
                <button>{'count is '}1</button>
              </Fragment>
            </InlineComponent>
          </div>
        </Component>
      </Component>
    );

    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component>
        <Component>
          <div>
            <InlineComponent>
              <Fragment>
                <div>
                  {'resource 1 is '}
                  {'0'}
                </div>
                <button>{'count is '}2</button>
              </Fragment>
            </InlineComponent>
          </div>
        </Component>
      </Component>
    );
  });

  it('replaces the resolved object without mutating the cache', async () => {
    resourceCache.a = caseA();
    const Cmp = component$((props: { initial: 'a' | null }) => {
      const key = useSignal<'a' | 'b' | null>(props.initial);
      const resource = useResource$(({ track }) => {
        const selected = track(key);
        return selected && resourceCache[selected];
      });
      return (
        <>
          <button id="a" onClick$={() => (key.value = 'a')}>
            A
          </button>
          <button id="b" onClick$={() => (key.value = 'b')}>
            B
          </button>
          <Resource
            value={resource}
            onResolved={(entry) => entry && <ResourceCase entry={entry} />}
          />
        </>
      );
    });

    const initialKey = render === ssrRenderToDom ? 'a' : null;
    const { container, document } = await render(<Cmp initial={initialKey} />);
    const output = () => document.querySelector('output')?.textContent;
    const select = async (key: 'a' | 'b') => {
      await trigger(container.element, '#' + key, 'click');
      await waitForDrain(container);
      await waitForDrain(container);
    };
    if (!initialKey) {
      await select('a');
    }

    expect(output()).toBe('Case A (featured)');
    await select('b');
    expect.soft(output()).toBe('Case B');
    expect.soft(resourceCache.a).toEqual(caseA());
    await select('a');
    expect(output()).toBe('Case A (featured)');
  });

  it('drops trailing items when the resolved array gets shorter', async () => {
    const Cmp = component$(() => {
      const shorter = useSignal(false);
      const resource = useResource$(({ track }) => (track(shorter) ? ['new'] : ['old', 'extra']));
      return (
        <>
          <button onClick$={() => (shorter.value = true)}>Shorten</button>
          <Resource value={resource} onResolved={(items) => <output>{items.join(',')}</output>} />
        </>
      );
    });

    const { container, document } = await render(<Cmp />);
    await waitForDrain(container);
    expect(document.querySelector('output')?.textContent).toBe('old,extra');
    await trigger(container.element, 'button', 'click');
    await waitForDrain(container);
    await waitForDrain(container);
    expect(document.querySelector('output')?.textContent).toBe('new');
  });

  it('should render array from resource', async () => {
    const Cmp = component$(() => {
      const resource = useResource$(() => {
        return [
          {
            id: 1,
            name: 'John Doe',
            age: 30,
          },
          {
            id: 2,
            name: 'Jane Smith',
            age: 25,
          },
        ];
      });

      return (
        <Resource
          value={resource}
          onResolved={(res) => {
            return res.map((val, index) => (
              <div key={index}>
                <p>{val.id}</p>
                <p>{val.name}</p>
                <p>{val.age}</p>
              </div>
            ));
          }}
        />
      );
    });

    const { vNode } = await render(<Cmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component ssr-required>
        <InlineComponent>
          <div>
            <p>
              <Signal>1</Signal>
            </p>
            <p>
              <Signal>John Doe</Signal>
            </p>
            <p>
              <Signal>30</Signal>
            </p>
          </div>
          <div>
            <p>
              <Signal>2</Signal>
            </p>
            <p>
              <Signal>Jane Smith</Signal>
            </p>
            <p>
              <Signal>25</Signal>
            </p>
          </div>
        </InlineComponent>
      </Component>
    );
  });
});

export const resourceResolvers = new Map<number, (result: { name: string }) => void>();
export const deferResourceResult = (id: number) =>
  new Promise<{ name: string }>((resolve) => resourceResolvers.set(id, resolve));

it('keeps the newer object when an older resource run resolves later', async () => {
  const Cmp = component$(() => {
    const id = useSignal(0);
    const resource = useResource$(({ track }) => {
      const current = track(id);
      return current ? deferResourceResult(current) : { name: 'initial' };
    });
    return (
      <>
        <button onClick$={() => id.value++}>Next</button>
        <Resource value={resource} onResolved={(result) => <output>{result.name}</output>} />
      </>
    );
  });

  const { container, document } = await domRender(<Cmp />);
  await waitForDrain(container);
  const output = () => document.querySelector('output')?.textContent;
  expect(output()).toBe('initial');
  await trigger(container.element, 'button', 'click');
  await trigger(container.element, 'button', 'click');

  resourceResolvers.get(2)!({ name: 'new' });
  await waitForDrain(container);
  await waitForDrain(container);
  expect(output()).toBe('new');

  resourceResolvers.get(1)!({ name: 'old' });
  await waitForDrain(container);
  await waitForDrain(container);
  expect(output()).toBe('new');
});

export const statsRequest = { done: false };
export const loadStats = async () => {
  statsRequest.done = false;
  await delay(50);
  statsRequest.done = true;
  return '3 visits';
};
export const failToLoadStats = async (): Promise<string> => {
  await delay(50);
  throw new Error('no stats');
};

describe('GIVEN a `<Resource>` inside a `<Pending>`', () => {
  const useInstead = 'Load the data with an async `useComputed$`';
  const Stats = component$(() => {
    const stats = useResource$(() => '3 visits');
    return <Resource value={stats} onResolved={(value) => <output>{value}</output>} />;
  });

  it('WHEN the server renders the page THEN it throws an error that says what to use instead', async () => {
    const Page = component$(() => {
      const stats = useResource$(() => '3 visits');
      return (
        <Pending>
          <Resource value={stats} onResolved={(value) => <output>{value}</output>} />
        </Pending>
      );
    });

    await expect(ssrRenderToDom(<Page />)).rejects.toThrow(useInstead);
  });

  it('WHEN a click adds the `<Resource>` in the browser THEN it throws too', async () => {
    const Page = component$(() => {
      const showStats = useSignal(false);
      return (
        <main>
          <button onClick$={() => (showStats.value = true)} />
          <Pending>{showStats.value && <Stats />}</Pending>
        </main>
      );
    });

    const { container, document } = await ssrRenderToDom(
      <Catch
        fallback$={$((error: Error) => (
          <output>{error.message}</output>
        ))}
      >
        <Page />
      </Catch>
    );
    await trigger(container.element, 'button', 'click');
    await waitForDrain(container);

    expect(document.querySelector('output')?.textContent).toContain(useInstead);
  });

  it('GIVEN a child component renders the `<Resource>` THEN it throws too', async () => {
    await expect(
      ssrRenderToDom(
        <Pending>
          <Stats />
        </Pending>
      )
    ).rejects.toThrow(useInstead);
  });

  it('GIVEN the `<Pending>` is only next to it THEN the page shows the loaded value', async () => {
    const { document } = await ssrRenderToDom(
      <main>
        <Pending>Ready</Pending>
        <Stats />
      </main>
    );

    expect(document.querySelector('output')?.textContent).toBe('3 visits');
  });
});

describe('GIVEN a `useResource$` still loading WHEN the server writes the page state', () => {
  it('GIVEN a button that uses the resource, and a `<Pending>` that is ready first THEN its content shows before the resource loads', async () => {
    const Title = component$(() => {
      const title = useComputed$(() => delay(5).then(() => 'Dashboard'));
      return <h1>{title.value}</h1>;
    });
    const Page = component$(() => {
      const stats = useResource$(() => loadStats());
      return (
        <main>
          <button onClick$={() => stats.value} />
          <Pending fallback$={() => <i>Loading</i>}>
            <Title />
          </Pending>
        </main>
      );
    });
    let loadedWhenTitleShows: boolean | undefined;

    await ssrRenderToDom(<Page />, {
      streaming: { inOrder: { strategy: 'direct' }, outOfOrder: true },
      stream: {
        write(chunk) {
          if (chunk.includes('Dashboard')) {
            loadedWhenTitleShows ??= statsRequest.done;
          }
        },
      },
    });

    expect(loadedWhenTitleShows).toBe(false);
  });

  it('GIVEN only a click handler uses the resource WHEN the user clicks THEN the handler gets the loaded value', async () => {
    const Page = component$(() => {
      const stats = useResource$(() => loadStats());
      const read = useSignal('');
      return (
        <button
          onClick$={async () => {
            read.value = await stats.value;
          }}
        >
          {read.value}
        </button>
      );
    });

    const { container, document } = await ssrRenderToDom(<Page />);
    await trigger(container.element, 'button', 'click');
    await waitForDrain(container);

    expect(document.querySelector('button')?.textContent).toBe('3 visits');
  });

  it('GIVEN the resource fails to load WHEN a click handler awaits its `value` THEN the handler gets the error', async () => {
    const Page = component$(() => {
      const stats = useResource$(() => failToLoadStats());
      const read = useSignal('');
      return (
        <button
          onClick$={async () => {
            read.value = await stats.value.catch((error) => error.message);
          }}
        >
          {read.value}
        </button>
      );
    });

    const { container, document } = await ssrRenderToDom(<Page />);
    await trigger(container.element, 'button', 'click');
    await waitForDrain(container);

    expect(document.querySelector('button')?.textContent).toBe('no stats');
  });
});

describe('GIVEN a user page resumed from the server, with a `useResource$` that loads the user', () => {
  it('WHEN the user opens the next profile, then clicks a button that reads the resource THEN the handler gets the next user', async () => {
    const Page = component$(() => {
      const id = useSignal(1);
      const user = useResource$(async ({ track }) => `user ${track(id)}`);
      const read = useSignal('');
      return (
        <>
          <button id="next" onClick$={() => id.value++} />
          <button
            id="read"
            onClick$={async () => {
              read.value = await user.value;
            }}
          >
            {read.value}
          </button>
          <Resource value={user} onResolved={(name) => <output>{name}</output>} />
        </>
      );
    });

    const { container, document } = await ssrRenderToDom(<Page />);
    await trigger(container.element, '#next', 'click');
    await waitForDrain(container);
    await trigger(container.element, '#read', 'click');
    await waitForDrain(container);

    expect(document.querySelector('output')?.textContent).toBe('user 2');
    expect(document.querySelector('#read')?.textContent).toBe('user 2');
  });
});
