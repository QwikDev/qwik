import {
  $,
  Fragment as Component,
  component$,
  Fragment,
  Slot,
  useComputed$,
  useSignal,
  useStore,
  useTask$,
  type QRL,
} from '@qwik.dev/core';
import { trigger } from '@qwik.dev/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { domRender, ssrRenderToDom } from '../../testing/rendering.unit-util';
import '../../testing/vdom-diff.unit-util';

const debug = false; //true;
Error.stackTraceLimit = 100;

const Placeholder = component$(() => <div />);
const Chord = (props: { children: string }) => <b>{props.children}</b>;

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: render regression', ({ render }) => {
  describe('issue #2608', () => {
    it('same tag', async () => {
      const Issue2608 = component$(() => {
        const show = useSignal(false);
        return (
          <>
            <button onClick$={() => (show.value = !show.value)} />
            {show.value && <div>Content</div>}
            <div>
              <input type="text" />
            </div>
          </>
        );
      });

      const { vNode, container, document } = await render(<Issue2608 />, { debug });
      // const toggle = page.locator('#issue-2608-btn');
      const input = () => document.querySelector('input') as HTMLInputElement;
      expect(input().value).toBe('');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button />
            {''}
            <div>
              <input type="text"></input>
            </div>
          </Fragment>
        </Component>
      );
      input().value = 'some text';
      await trigger(container.element, 'button', 'click'); // show
      expect(input().value).toBe('some text');
      await trigger(container.element, 'button', 'click'); // hide
      expect(input().value).toBe('some text');
      await trigger(container.element, 'button', 'click'); // show
      expect(input().value).toBe('some text');
    });

    it('different tag', async () => {
      const Issue2608 = component$(() => {
        const show = useSignal(false);
        return (
          <>
            <button onClick$={() => (show.value = !show.value)} />
            {show.value && <span>Content</span>}
            <div>
              <input type="text" />
            </div>
          </>
        );
      });

      const { vNode, container, document } = await render(<Issue2608 />, { debug });
      // const toggle = page.locator('#issue-2608-btn');
      const input = () => document.querySelector('input') as HTMLInputElement;
      expect(input().value).toBe('');
      expect(vNode).toMatchVDOM(
        <Component ssr-required>
          <Fragment ssr-required>
            <button />
            {''}
            <div>
              <input type="text"></input>
            </div>
          </Fragment>
        </Component>
      );
      input().value = 'some text';
      await trigger(container.element, 'button', 'click'); // show
      expect(input().value).toBe('some text');
      await trigger(container.element, 'button', 'click'); // hide
      expect(input().value).toBe('some text');
      await trigger(container.element, 'button', 'click'); // show
      expect(input().value).toBe('some text');
    });
  });

  describe('issue #9009', () => {
    it('should notify a task tracking a wrapped prop after repeated parent renders', async () => {
      // Module-scope log: a captured array would be serialized, so SSR would push into a copy
      const taskLog: boolean[] = ((globalThis as any).log = []);

      const Panel = component$<{ open?: boolean; onClose$?: QRL<() => void> }>((props) => {
        useTask$(({ track }) => {
          (globalThis as any).log.push(track(() => props.open) === true);
        });
        return (
          <dialog open={props.open === true}>
            <button id="close" onClick$={props.onClose$} />
          </dialog>
        );
      });

      const Issue9009 = component$(() => {
        const store = useStore<{ action?: string; loading: boolean }>({ loading: false });
        return (
          <main>
            <button id="reload" onClick$={() => (store.loading = !store.loading)} />
            <button id="open" onClick$={() => (store.action = 'FILTERS')} />
            {store.loading ? <p>Loading</p> : <p>Loaded</p>}
            <Panel
              open={store.action === 'FILTERS'}
              onClose$={$(() => {
                store.action = undefined;
              })}
            />
          </main>
        );
      });

      const { container } = await render(<Issue9009 />, { debug });
      expect(taskLog).toEqual([false]);

      // Two parent renders without the task running in between create newer, equivalent wrappers
      await trigger(container.element, '#reload', 'click');
      await trigger(container.element, '#reload', 'click');
      expect(taskLog).toEqual([false]);

      await trigger(container.element, '#open', 'click');
      expect(taskLog).toEqual([false, true]);

      await trigger(container.element, '#close', 'click');
      expect(taskLog).toEqual([false, true, false]);
    });
  });

  describe('issue #9189', () => {
    it('should keep updating attributes of an element after a component is inserted before it', async () => {
      const Alert = component$<{ message: string }>((props) => (
        <div role="alert">{props.message}</div>
      ));

      const Issue9189 = component$(() => {
        const error = useSignal('');
        const busy = useSignal(false);
        return (
          <section>
            {!!error.value && <Alert message={error.value} />}
            <button
              id="pay"
              aria-busy={busy.value || undefined}
              class={['pay', busy.value && 'busy']}
              onClick$={() => {
                error.value = '';
                busy.value = true;
              }}
            />
            <button
              id="decline"
              onClick$={() => {
                error.value = 'Card declined';
                busy.value = false;
              }}
            />
          </section>
        );
      });

      const { container, document } = await render(<Issue9189 />, { debug });
      const pay = () => document.querySelector('#pay')!;

      await trigger(container.element, '#pay', 'click');
      expect(pay().getAttribute('class')).toBe('pay busy');
      expect(pay().getAttribute('aria-busy')).toBe('true');

      await trigger(container.element, '#decline', 'click');
      expect(document.querySelector('[role=alert]')!.textContent).toBe('Card declined');
      expect(pay().getAttribute('class')).toBe('pay');
      expect(pay().hasAttribute('aria-busy')).toBe(false);

      await trigger(container.element, '#pay', 'click');
      expect(document.querySelectorAll('[role=alert]')).toHaveLength(0);
      expect(pay().getAttribute('class')).toBe('pay busy');
      expect(pay().getAttribute('aria-busy')).toBe('true');
    });
  });

  describe('conditional siblings', () => {
    it('should insert a conditional element in place before an empty conditional', async () => {
      const Cmp = component$(() => {
        const first = useSignal(false);
        const second = useSignal(false);
        return (
          <div>
            <button id="first" onClick$={() => (first.value = true)} />
            {first.value && <i id="a" />}
            {second.value && <i id="b" />}
            <button id="second" onClick$={() => (second.value = true)} />
          </div>
        );
      });

      const { container, document } = await render(<Cmp />, { debug });
      const ids = () => Array.from(document.querySelectorAll('[id]'), (el) => el.id);

      await trigger(container.element, '#first', 'click');
      expect(ids()).toEqual(['first', 'a', 'second']);

      await trigger(container.element, '#second', 'click');
      expect(ids()).toEqual(['first', 'a', 'b', 'second']);
    });

    it('should insert a projected conditional in place before an empty conditional', async () => {
      const Wrapper = component$(() => (
        <div>
          <Slot />
          <span id="after" />
        </div>
      ));
      const Cmp = component$(() => {
        const first = useSignal(false);
        const second = useSignal(false);
        return (
          <>
            <button id="first" onClick$={() => (first.value = true)} />
            <Wrapper>
              {first.value && <i id="a" />}
              {second.value && <i id="b" />}
            </Wrapper>
          </>
        );
      });

      const { container, document } = await render(<Cmp />, { debug });
      const ids = () => Array.from(document.querySelectorAll('[id]'), (el) => el.id);

      await trigger(container.element, '#first', 'click');
      expect(ids()).toEqual(['first', 'a', 'after']);
    });
  });

  describe('props derived from render-local values', () => {
    const Child = component$<{ open?: boolean }>((props) => {
      const computedOpen = useComputed$(() => props.open === true);
      const trackedOpen = useSignal(false);
      useTask$(({ track }) => {
        trackedOpen.value = track(() => props.open) === true;
      });
      return (
        <p>
          {String(props.open)} {String(computedOpen.value)} {String(trackedOpen.value)}
        </p>
      );
    });

    it('should update subscribers of an expression prop', async () => {
      const Parent = component$(() => {
        const items = useSignal<string[]>([]);
        const visible = items.value.slice(0, 5);
        return (
          <>
            <button onClick$={() => (items.value = [...items.value, 'item'])} />
            <Child open={visible.length > 0} />
          </>
        );
      });

      const { container, document } = await render(<Parent />, { debug });
      expect(document.querySelector('p')!.textContent).toBe('false false false');

      await trigger(container.element, 'button', 'click');
      expect(document.querySelector('p')!.textContent).toBe('true true true');
    });

    it('should update subscribers of a member prop', async () => {
      const Parent = component$(() => {
        const items = useSignal<string[]>([]);
        const state = { open: items.value.length > 0 };
        return (
          <>
            <button onClick$={() => (items.value = [...items.value, 'item'])} />
            <Child open={state.open} />
          </>
        );
      });

      const { container, document } = await render(<Parent />, { debug });
      expect(document.querySelector('p')!.textContent).toBe('false false false');

      await trigger(container.element, 'button', 'click');
      expect(document.querySelector('p')!.textContent).toBe('true true true');
    });
  });

  describe('inserted siblings', () => {
    it('should keep the next sibling children when inserting an element without children', async () => {
      const Cmp = component$(() => {
        const rows = useSignal(['field']);
        return (
          <form>
            <button type="button" onClick$={() => (rows.value = ['divider', ...rows.value])} />
            {rows.value.map((row) =>
              row === 'divider' ? (
                <hr />
              ) : (
                <label>
                  <input />
                </label>
              )
            )}
          </form>
        );
      });

      const { container, document } = await render(<Cmp />, { debug });
      const input = document.querySelector('input')!;
      input.value = 'typed';

      await trigger(container.element, 'button', 'click');
      expect(document.querySelector('hr')).not.toBeNull();
      expect(document.querySelector('input')).toBe(input);
      expect(input.value).toBe('typed');
    });

    it('should keep a component in the next sibling when inserting an element without children', async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        return (
          <button id="count" onClick$={() => count.value++}>
            {count.value}
          </button>
        );
      });
      const Cmp = component$(() => {
        const rows = useSignal(['counter']);
        return (
          <div>
            <button id="add" onClick$={() => (rows.value = ['divider', ...rows.value])} />
            {rows.value.map((row) =>
              row === 'divider' ? (
                <hr />
              ) : (
                <section>
                  <Counter />
                </section>
              )
            )}
          </div>
        );
      });

      const { container, document } = await render(<Cmp />, { debug });
      await trigger(container.element, '#count', 'click');
      expect(document.querySelector('#count')!.textContent).toBe('1');

      await trigger(container.element, '#add', 'click');
      expect(document.querySelector('hr')).not.toBeNull();
      expect(document.querySelector('#count')!.textContent).toBe('1');
    });
  });

  describe('keyed list: SSR-shared text of keyed fragments after a keyed swap', () => {
    // SSR writes the text of adjacent keyed fragments ("t1", "t2") as one DOM Text node. Swapping the keyed
    // placeholders around them must not duplicate, overwrite or drop that text after resume.
    it('element placeholders, text after the swapped items', async () => {
      const Cmp = component$(() => {
        const done = useSignal(false);
        return (
          <div>
            <button onClick$={() => (done.value = true)} />
            <section>
              {done.value ? <b key="c0">X0</b> : <i key="c0" />}
              <Fragment key="t1">t1</Fragment>
              <Fragment key="t2">t2</Fragment>
              {done.value ? <b key="c3">X3</b> : <i key="c3" />}
              <Fragment key="t4">t4</Fragment>
            </section>
          </div>
        );
      });
      const { container, document } = await render(<Cmp />, { debug });
      await trigger(container.element, 'button', 'click');
      expect(document.querySelector('section')!.textContent).toBe('X0t1t2X3t4');
    });

    it('element placeholders, no text after the swapped items', async () => {
      const Cmp = component$(() => {
        const done = useSignal(false);
        return (
          <div>
            <button onClick$={() => (done.value = true)} />
            <section>
              {done.value ? <b key="c0">X0</b> : <i key="c0" />}
              <Fragment key="t1">t1</Fragment>
              <Fragment key="t2">t2</Fragment>
              {done.value ? <b key="c3">X3</b> : <i key="c3" />}
              {done.value ? <b key="c4">X4</b> : <i key="c4" />}
            </section>
          </div>
        );
      });
      const { container, document } = await render(<Cmp />, { debug });
      await trigger(container.element, 'button', 'click');
      expect(document.querySelector('section')!.textContent).toBe('X0t1t2X3X4');
    });

    it('component placeholders replaced by keyed fragments', async () => {
      const Cmp = component$(() => {
        const done = useSignal(false);
        return (
          <div>
            <button onClick$={() => (done.value = true)} />
            <section>
              {done.value ? (
                <Fragment key="c0">
                  <Chord key="c0">X0</Chord>
                </Fragment>
              ) : (
                <Placeholder key="c0" />
              )}
              <Fragment key="t1">t1</Fragment>
              <Fragment key="t2">t2</Fragment>
              {done.value ? (
                <Fragment key="c3">
                  <Chord key="c3">X3</Chord>
                </Fragment>
              ) : (
                <Placeholder key="c3" />
              )}
              <Fragment key="t4">t4</Fragment>
            </section>
          </div>
        );
      });
      const { container, document } = await render(<Cmp />, { debug });
      await trigger(container.element, 'button', 'click');
      expect(document.querySelector('section')!.textContent).toBe('X0t1t2X3t4');
    });
  });

  describe('issue #9328', () => {
    it('should leave projected content in place when the preceding key changes', async () => {
      const Box = component$<{ lang: string }>((props) => (
        <div>
          <div key={props.lang}>{props.lang}</div>
          <Slot />
        </div>
      ));
      const Parent = component$(() => {
        const lang = useSignal('en');
        return (
          <Box lang={lang.value}>
            <button onClick$={() => (lang.value = lang.value === 'en' ? 'fr' : 'en')}>
              toggle
            </button>
          </Box>
        );
      });
      const { container, document } = await render(<Parent />, { debug });
      const button = document.querySelector('button')!;
      const move = vi.spyOn(document as any, 'mutateMove');
      const remove = vi.spyOn(document as any, 'mutateRemove');

      await trigger(container.element, 'button', 'click');
      expect(button.previousSibling?.textContent).toBe('fr');
      expect(document.querySelector('button')).toBe(button);
      expect(move.mock.calls.some(([node]) => node === button)).toBe(false);
      expect(remove.mock.calls.some(([node]) => node === button)).toBe(false);

      await trigger(container.element, 'button', 'click');
      expect(button.previousSibling?.textContent).toBe('en');
      expect(move.mock.calls.some(([node]) => node === button)).toBe(false);
      expect(remove.mock.calls.some(([node]) => node === button)).toBe(false);
    });
  });

  describe('issue #9370', () => {
    it.each([
      ['an empty list', false],
      ['a nested list ending empty', true],
    ])('should keep the siblings after %s on re-render', async (_, isNested) => {
      const Counter = component$(() => {
        const count = useSignal(0);
        return (
          <button id="count" onClick$={() => count.value++}>
            {count.value}
          </button>
        );
      });
      const List = component$(() => {
        const clicks = useSignal(0);
        const label = `clicked ${clicks.value}`;
        const items: string[] = [];
        const list = items.map((item) => <i key={item}>{item}</i>);
        return (
          <>
            {isNested ? [list] : list}
            {label}
            <Counter />
            <b>{label}</b>
            <button id="rerender" onClick$={() => clicks.value++} />
          </>
        );
      });
      const Parent = component$(() => {
        const shown = useSignal(false);
        if (!shown.value) {
          return <button id="show" onClick$={() => (shown.value = true)} />;
        }
        return <List />;
      });

      const { container, document } = await render(<Parent />, { debug });
      await trigger(container.element, '#show', 'click');
      await trigger(container.element, '#count', 'click');
      const siblings = () => Array.from(document.querySelector('b')!.parentNode!.childNodes);
      const siblingsBefore = siblings();

      await trigger(container.element, '#rerender', 'click');
      expect(document.querySelector('#count')!.textContent).toBe('1');
      expect(document.querySelector('b')!.textContent).toBe('clicked 1');
      const siblingsAfter = siblings();
      expect(siblingsAfter.length).toBe(siblingsBefore.length);
      expect(siblingsAfter.every((node, i) => node === siblingsBefore[i])).toBe(true);
    });
  });

  describe('prop forwarded from a render-local array element', () => {
    it('should update a grandchild computed and prop', async () => {
      type Item = { id: number };
      const Text = component$<{ id: number }>((props) => <p class="text">text {props.id}</p>);
      const Inner = component$<{ item: Item }>((props) => {
        const id = useComputed$(() => props.item.id);
        return (
          <>
            <p class="computed">computed {id.value}</p>
            <Text id={props.item.id} />
          </>
        );
      });
      const Middle = component$<{ item: Item }>((props) => (
        <>
          <p class="middle">middle {props.item.id}</p>
          <Inner item={props.item} />
        </>
      ));
      const Parent = component$(() => {
        const count = useSignal(1);
        const items = [{ id: count.value }];
        return (
          <>
            <button onClick$={() => count.value++} />
            <Middle item={items[0]} />
          </>
        );
      });

      const { container, document } = await render(<Parent />, { debug });
      const text = (cls: string) => document.querySelector(cls)!.textContent;
      await trigger(container.element, 'button', 'click');
      // The resumed computed's QRL loads lazily, after the click has drained
      await vi.waitFor(() => {
        expect(text('.middle')).toBe('middle 2');
        expect(text('.computed')).toBe('computed 2');
        expect(text('.text')).toBe('text 2');
      });
    });
  });
});
