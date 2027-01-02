import { domRender, ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import {
  component$,
  Fragment,
  Fragment as Component,
  useComputed$,
  useSignal,
  useStore,
} from '@qwik.dev/core';
import { Each } from '../control-flow/each';
import { delay } from '../shared/utils/promises';
import { holdCodeOf, recordQErrors } from './held-code';

const debug = false; //true;
Error.stackTraceLimit = 100;

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: loops', ({ render }) => {
  it('should render each item', async () => {
    const Cmp = component$(() => {
      return (
        <div id="loop">
          <Each
            items={['a', 'b', 'c']}
            key$={(item) => item}
            item$={(item) => <div>Hello {item}</div>}
          />
        </div>
      );
    });
    const { vNode, document } = await render(<Cmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component>
        <div id="loop">
          <Component>
            <div>Hello a</div>
            <div>Hello b</div>
            <div>Hello c</div>
          </Component>
        </div>
      </Component>
    );
    await expect(document.querySelector('#loop')).toMatchDOM(
      <div id="loop">
        <div>Hello a</div>
        <div>Hello b</div>
        <div>Hello c</div>
      </div>
    );
  });

  it('should render nested each items', async () => {
    const Cmp = component$(() => {
      return (
        <div id="loop">
          <Each
            items={[
              ['a', 'b'],
              ['c', 'd'],
            ]}
            key$={(_, index) => String(index)}
            item$={(items) => (
              <Each
                items={items}
                key$={(_, index) => String(index)}
                item$={(item) => <span>{item}</span>}
              />
            )}
          />
        </div>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await expect(document.getElementById('loop')).toMatchDOM(
      <div id="loop">
        <span>a</span>
        <span>b</span>
        <span>c</span>
        <span>d</span>
      </div>
    );
  });

  it('should render long each item', async () => {
    const Cmp = component$(() => {
      return (
        <div id="loop">
          <Each
            items={['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']}
            key$={(item) => item}
            item$={(item) => <div>Hello {item}</div>}
          />
        </div>
      );
    });
    const { vNode, document } = await render(<Cmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component>
        <div id="loop">
          <Component>
            <div>Hello a</div>
            <div>Hello b</div>
            <div>Hello c</div>
            <div>Hello d</div>
            <div>Hello e</div>
            <div>Hello f</div>
            <div>Hello g</div>
            <div>Hello h</div>
            <div>Hello i</div>
            <div>Hello j</div>
          </Component>
        </div>
      </Component>
    );
    await expect(document.querySelector('#loop')).toMatchDOM(
      <div id="loop">
        <div>Hello a</div>
        <div>Hello b</div>
        <div>Hello c</div>
        <div>Hello d</div>
        <div>Hello e</div>
        <div>Hello f</div>
        <div>Hello g</div>
        <div>Hello h</div>
        <div>Hello i</div>
        <div>Hello j</div>
      </div>
    );
  });

  describe('signal', async () => {
    it('should update each item', async () => {
      const Cmp = component$(() => {
        const items = useSignal(['a', 'b', 'c']);
        return (
          <>
            <div id="loop">
              <Each
                items={items.value}
                key$={(item) => item}
                item$={(item) => <div>Hello {item}</div>}
              />
            </div>
            <button onClick$={() => (items.value = ['d', 'e', 'f'])}>Update</button>
          </>
        );
      });
      const { vNode, document } = await render(<Cmp />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello a</div>
                <div>Hello b</div>
                <div>Hello c</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello d</div>
                <div>Hello e</div>
                <div>Hello f</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello d</div>
          <div>Hello e</div>
          <div>Hello f</div>
        </div>
      );
    });

    it('should keep reused keyed rows unchanged when item content changes', async () => {
      const Cmp = component$(() => {
        const items = useSignal([
          { id: 'a', label: 'Hello a' },
          { id: 'b', label: 'Hello b' },
          { id: 'c', label: 'Hello c' },
        ]);
        return (
          <>
            <div id="loop">
              <Each
                items={items.value}
                key$={(item) => item.id}
                item$={(item) => <div>{item.label}</div>}
              />
            </div>
            <button
              onClick$={() => {
                items.value = [
                  { id: 'a', label: 'Hello a' },
                  { id: 'b', label: 'Updated b' },
                  { id: 'c', label: 'Hello c' },
                ];
              }}
            >
              Update
            </button>
          </>
        );
      });

      const { document } = await render(<Cmp />, { debug });
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
      await trigger(document.body, 'button', 'click');
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
    });

    it('should swap items without re-rendering the rest', async () => {
      (globalThis as any).testCount = 0;
      const Cmp = component$(() => {
        const items = useSignal(['a', 'b', 'c']);
        return (
          <>
            <div id="loop">
              <Each
                items={items.value}
                key$={(item) => item}
                item$={(item) => {
                  (globalThis as any).testCount++;
                  return <div>Hello {item}</div>;
                }}
              />
            </div>
            <button
              onClick$={() => {
                items.value = ['c', 'b', 'a'];
              }}
            >
              Update
            </button>
          </>
        );
      });

      const { vNode, document } = await render(<Cmp />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello a</div>
                <div>Hello b</div>
                <div>Hello c</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello c</div>
                <div>Hello b</div>
                <div>Hello a</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello c</div>
          <div>Hello b</div>
          <div>Hello a</div>
        </div>
      );
      expect((globalThis as any).testCount).toBe(3);
    });
  });

  describe('store', async () => {
    it('should update each item', async () => {
      const Cmp = component$(() => {
        const items = useStore({
          value: ['a', 'b', 'c'],
        });
        return (
          <>
            <div id="loop">
              <Each
                items={items.value}
                key$={(item) => item}
                item$={(item) => <div>Hello {item}</div>}
              />
            </div>
            <button onClick$={() => (items.value = ['d', 'e', 'f'])}>Update</button>
          </>
        );
      });
      const { vNode, document } = await render(<Cmp />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello a</div>
                <div>Hello b</div>
                <div>Hello c</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello d</div>
                <div>Hello e</div>
                <div>Hello f</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello d</div>
          <div>Hello e</div>
          <div>Hello f</div>
        </div>
      );
    });

    it('should keep reused keyed rows unchanged when item content changes', async () => {
      const Cmp = component$(() => {
        const items = useStore({
          value: [
            { id: 'a', label: 'Hello a' },
            { id: 'b', label: 'Hello b' },
            { id: 'c', label: 'Hello c' },
          ],
        });
        return (
          <>
            <div id="loop">
              <Each
                items={items.value}
                key$={(item) => item.id}
                item$={(item) => <div>{item.label}</div>}
              />
            </div>
            <button
              onClick$={() => {
                items.value = [
                  { id: 'a', label: 'Hello a' },
                  { id: 'b', label: 'Updated b' },
                  { id: 'c', label: 'Hello c' },
                ];
              }}
            >
              Update
            </button>
          </>
        );
      });

      const { document } = await render(<Cmp />, { debug });
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
      await trigger(document.body, 'button', 'click');
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
    });

    it('should swap items without re-rendering the rest', async () => {
      (globalThis as any).testCount = 0;
      const Cmp = component$(() => {
        const items = useStore({
          value: ['a', 'b', 'c'],
        });
        return (
          <>
            <div id="loop">
              <Each
                items={items.value}
                key$={(item) => item}
                item$={(item) => {
                  (globalThis as any).testCount++;
                  return <div>Hello {item}</div>;
                }}
              />
            </div>
            <button
              onClick$={() => {
                items.value = ['c', 'b', 'a'];
              }}
            >
              Update
            </button>
          </>
        );
      });

      const { vNode, document } = await render(<Cmp />, { debug });
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello a</div>
                <div>Hello b</div>
                <div>Hello c</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello a</div>
          <div>Hello b</div>
          <div>Hello c</div>
        </div>
      );
      await trigger(document.body, 'button', 'click');
      expect(vNode).toMatchVDOM(
        <Component>
          <Fragment>
            <div id="loop">
              <Component ssr-required>
                <div>Hello c</div>
                <div>Hello b</div>
                <div>Hello a</div>
              </Component>
            </div>
            <button>Update</button>
          </Fragment>
        </Component>
      );
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>Hello c</div>
          <div>Hello b</div>
          <div>Hello a</div>
        </div>
      );
      expect((globalThis as any).testCount).toBe(3);
    });
  });
});

describe('Each while a computed its item$ reads is being preloaded', () => {
  const List = component$(() => {
    const items = useSignal(['a', 'b']);
    const count = useSignal(1);
    const total = useComputed$(() => count.value * 10, { serializationStrategy: 'never' });
    return (
      <>
        <div id="loop">
          <Each
            items={items.value}
            key$={(item: string) => item}
            item$={(item: string) => {
              const size = total.value > 5 ? 'big' : 'small';
              return (
                <div>
                  {item} {size}
                </div>
              );
            }}
          />
        </div>
        <button onClick$={() => (items.value = ['c', 'd'])}>Update</button>
      </>
    );
  });

  it('keeps its rows until that code lands: rows a and b stay, then c and d show', async () => {
    const { document } = await ssrRenderToDom(<List />, { debug });
    const totalCode = holdCodeOf((symbol) => symbol.includes('_total_useComputed_'));
    try {
      const updating = trigger(document.body, 'button', 'click');
      await delay(20);
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>a big</div>
          <div>b big</div>
        </div>
      );
      totalCode.release();
      await updating;
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>c big</div>
          <div>d big</div>
        </div>
      );
    } finally {
      totalCode.restore();
    }
  });

  it('keeps its rows when that code never arrives: rows a and b stay and a qerror fires after 10 seconds', async () => {
    const { document } = await ssrRenderToDom(<List />, { debug });
    const totalCode = holdCodeOf((symbol) => symbol.includes('_total_useComputed_'));
    const { qErrors, stop } = recordQErrors(document);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      void trigger(document.body, 'button', 'click');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(qErrors).toHaveLength(1);
      await expect(document.getElementById('loop')).toMatchDOM(
        <div id="loop">
          <div>a big</div>
          <div>b big</div>
        </div>
      );
    } finally {
      vi.useRealTimers();
      stop();
      totalCode.restore();
    }
  });
});
