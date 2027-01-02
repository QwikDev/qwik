import {
  Fragment as Component,
  Fragment,
  Slot,
  component$,
  useComputed$,
  useSignal,
  type Signal,
} from '@qwik.dev/core';
import { domRender, ssrRenderToDom, trigger, waitForDrain } from '@qwik.dev/core/testing';
import { describe, expect, it } from 'vitest';
import { delay } from '../shared/utils/promises';

const debug = false; //true;
Error.stackTraceLimit = 100;

const loading = {
  finish: {} as Record<string, () => void>,
  load: (tab: string) =>
    new Promise<string>((resolve) => (loading.finish[tab] = () => resolve(`content of ${tab}`))),
};

const PromiseTabs = component$<{ tab: Signal<string> }>(({ tab }) => {
  const content = tab.value ? loading.load(tab.value) : 'no tab';
  return <p>{content}</p>;
});

const ComputedTabs = component$<{ tab: Signal<string> }>(({ tab }) => {
  const loaded = useComputed$(() => loading.load(tab.value));
  const content = tab.value ? loaded.value : 'no tab';
  return <p>{content}</p>;
});

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: render promise', ({ render }) => {
  it('should render promise', async () => {
    const TestCmp = component$(() => {
      const promise = Promise.resolve('PROMISE_VALUE');
      return <div>{promise}</div>;
    });

    const { vNode } = await render(<TestCmp />, { debug });
    expect(vNode).toMatchVDOM(
      <Component>
        <div>
          <Fragment>PROMISE_VALUE</Fragment>
        </div>
      </Component>
    );
  });

  it('should handle thrown Promise', async () => {
    const Child = component$(() => {
      const signal = useSignal(0);
      if (signal.value === 0) {
        throw Promise.resolve(signal.value++);
      }
      return 'child';
    });
    const Cmp = component$(() => {
      return (
        <div>
          <Child />
        </div>
      );
    });
    const { document } = await render(<Cmp />, { debug });
    expect(document.querySelector('div')).toHaveProperty('textContent', 'child');
  });

  it('should not duplicate projected element children when component throws a promise on first render', async () => {
    const Wrapper = component$(() => (
      <form>
        <Slot />
      </form>
    ));
    const Title = component$(() => <header>title</header>);
    const Footer = component$(() => <footer>footer</footer>);
    const Cmp = component$(() => {
      // The thrown promise writes a tracked signal, scheduling a second diff
      // pass before <Wrapper> has rendered its <Slot>. The trailing <Footer />
      // is required: matching it moves the cursor past the stale <div>, so
      // expectNoMore() would not clean it up.
      const store = useSignal<string>();
      if (!store.value) {
        throw Promise.resolve().then(() => {
          store.value = 'resolved';
        });
      }
      return (
        <Wrapper>
          <Title />
          <div class="fields">{store.value}</div>
          <Footer />
        </Wrapper>
      );
    });
    const { document } = await render(<Cmp />, { debug });
    expect(document.querySelectorAll('div.fields')).toHaveLength(1);
    expect(document.querySelectorAll('header')).toHaveLength(1);
    expect(document.querySelectorAll('footer')).toHaveLength(1);
  });

  it('should not duplicate named slot content when component throws a promise on first render', async () => {
    const Wrapper = component$(() => (
      <form>
        <section>
          <Slot name="top" />
        </section>
        <Slot />
      </form>
    ));
    const Title = component$(() => <header>title</header>);
    const Footer = component$(() => <footer>footer</footer>);
    const Cmp = component$(() => {
      const store = useSignal<string>();
      if (!store.value) {
        throw Promise.resolve().then(() => {
          store.value = 'resolved';
        });
      }
      return (
        <Wrapper>
          <div q:slot="top" class="banner">
            banner
          </div>
          <Title />
          <div class="fields">{store.value}</div>
          <Footer />
        </Wrapper>
      );
    });
    const { document } = await render(<Cmp />, { debug });
    expect(document.querySelectorAll('div.banner')).toHaveLength(1);
    expect(document.querySelectorAll('div.fields')).toHaveLength(1);
    expect(document.querySelectorAll('header')).toHaveLength(1);
    expect(document.querySelectorAll('footer')).toHaveLength(1);
  });

  describe.each([
    ['a promise', PromiseTabs],
    ['an async `useComputed$`', ComputedTabs],
  ] as const)(
    "GIVEN a panel with a status, 'open' or 'closed', and two tabs that each render %s WHEN the user opens tab 'A', then closes the panel before 'A' loads",
    (_content, Tabs) => {
      const closePanelDuringLoad = async () => {
        const Status = component$<{ open: Signal<boolean> }>(({ open }) => (
          <i>{open.value ? 'open' : 'closed'}</i>
        ));
        const Page = component$(() => {
          const open = useSignal(true);
          const tab = useSignal('');
          const hidden = !open.value;
          return (
            <main>
              <button id="open-a" onClick$={() => (tab.value = 'A')} />
              <button id="open-b" onClick$={() => (tab.value = 'B')} />
              <button
                id="close"
                onClick$={() => {
                  open.value = false;
                  tab.value = '';
                }}
              />
              <section hidden={hidden}>
                <Status open={open} />
                <Tabs tab={tab} />
              </section>
            </main>
          );
        });
        const { document, container } = await render(<Page />, { debug });
        const click = async (selector: string) => {
          await trigger(document.body, selector, 'click', undefined, { waitForIdle: false });
          await delay(10);
        };
        await click('#open-a');
        await click('#close');
        return { document, container, click };
      };

      it("WHEN 'A' loads THEN rendering ends", async () => {
        const { document, container } = await closePanelDuringLoad();
        loading.finish.A();
        await waitForDrain(container);
        expect(document.querySelector('p')!.textContent).toBe('no tab');
      });

      it("WHEN the user opens tab 'B', and 'A' loads first THEN 'B' renders once it loads", async () => {
        const { document, container, click } = await closePanelDuringLoad();
        await click('#open-b');
        loading.finish.A();
        await delay(10);
        loading.finish.B();
        await waitForDrain(container);
        expect(document.querySelector('p')!.textContent).toBe('content of B');
      });
    }
  );
});
