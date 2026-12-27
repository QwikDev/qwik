import { domRender, ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { describe, expect, it, onTestFinished } from 'vitest';
import { $, component$, Fragment as Component, useSignal } from '@qwik.dev/core';
import { ErrorProvider } from '../../testing/rendering.unit-util';

const debug = false; //true;
Error.stackTraceLimit = 100;

const settlesWithin = (promise: Promise<unknown>, ms = 50) =>
  Promise.race([
    promise.then(() => 'settled'),
    new Promise((resolve) => setTimeout(() => resolve('still pending'), ms)),
  ]);

const holdPendingClick = () => {
  (globalThis as any).pendingClick = new Promise<void>((resolve) => {
    (globalThis as any).releasePendingClick = resolve;
    onTestFinished(() => {
      resolve();
      (globalThis as any).pendingClick = undefined;
      (globalThis as any).releasePendingClick = undefined;
    });
  });
};

describe.each([
  { render: ssrRenderToDom }, //
  { render: domRender }, //
])('$render.name: events', ({ render }) => {
  it('should render event value', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <button
          onClick$={() => {
            (globalThis as any).logs.push('clicked');
          }}
        ></button>
      );
    });

    const { vNode, document } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <button></button>
      </Component>
    );
    await trigger(document.body, 'button', 'click');
    expect((globalThis as any).logs).toEqual(['clicked']);
    (globalThis as any).logs = undefined;
  });
  it('should register event listeners on a dynamic string tag', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      const Tag = 'button' as any;
      return (
        <Tag
          onClick$={() => {
            (globalThis as any).logs.push('clicked');
          }}
        ></Tag>
      );
    });

    const { document } = await render(<Cmp />, { debug });

    await trigger(document.body, 'button', 'click');
    expect((globalThis as any).logs).toEqual(['clicked']);
    (globalThis as any).logs = undefined;
  });
  it('should render event falsy value', async () => {
    const Cmp = component$(() => {
      return <button onClick$={undefined}></button>;
    });

    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <button></button>
      </Component>
    );
  });
  it('should render events array of falsy value', async () => {
    const Cmp = component$(() => {
      return <button onClick$={[undefined, undefined]}></button>;
    });

    const { vNode } = await render(<Cmp />, { debug });

    expect(vNode).toMatchVDOM(
      <Component>
        <button></button>
      </Component>
    );
  });

  it('should not throw if event handler is array with undefined value', async () => {
    const Cmp = component$(() => {
      return <button onClick$={[undefined]}></button>;
    });

    const { vNode, document } = await render(<Cmp />, { debug });
    await trigger(document.body, 'button', 'click');

    expect(vNode).toMatchVDOM(
      <Component>
        <button></button>
      </Component>
    );
  });

  it('registers touchmove as passive', async () => {
    const Cmp = component$(() => {
      return (
        // @qwik-disable-next-line preventdefault-passive-check
        <div passive:touchmove preventdefault:touchmove onTouchMove$={() => {}}></div>
      );
    });

    const { document } = await render(<Cmp />, { debug });

    const ev = await trigger(document.body, 'div', 'touchmove');

    expect(ev!.defaultPrevented).toBe(false);
  });

  it('dispatches capture handlers before bubbling handlers', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <div
          capture:click
          onClick$={() => {
            (globalThis as any).logs.push('parent capture');
          }}
        >
          <button
            onClick$={() => {
              (globalThis as any).logs.push('button bubble');
            }}
          ></button>
        </div>
      );
    });

    const { document } = await render(<Cmp />, { debug });

    await trigger(document.body, 'button', 'click');
    expect((globalThis as any).logs).toEqual(['parent capture', 'button bubble']);
    (globalThis as any).logs = undefined;
  });

  it('stops bubbling after capture stoppropagation', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <div
          capture:click
          stoppropagation:click
          onClick$={() => {
            (globalThis as any).logs.push('parent capture');
          }}
        >
          <button
            onClick$={() => {
              (globalThis as any).logs.push('button bubble');
            }}
          ></button>
        </div>
      );
    });

    const { document } = await render(<Cmp />, { debug });

    await trigger(document.body, 'button', 'click');
    expect((globalThis as any).logs).toEqual(['parent capture']);
    (globalThis as any).logs = undefined;
  });

  it('applies parent preventdefault when a child button click bubbles through an anchor', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <a
          href="https://qwik.dev"
          preventdefault:click
          onClick$={() => {
            (globalThis as any).logs.push('parent');
          }}
        >
          <button
            onClick$={async () => {
              (globalThis as any).logs.push('child');
            }}
          ></button>
        </a>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    const ev = await trigger(document.body, 'button', 'click');

    expect(ev?.defaultPrevented).toBe(true);
    expect((globalThis as any).logs).toEqual(['child', 'parent']);
    (globalThis as any).logs = undefined;
  });

  it("an event's target is the element it fired on: a click on a button gives that button", async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <button
          id="save"
          onClick$={(event) => {
            (globalThis as any).logs.push((event.target as Element | null)?.id);
          }}
        ></button>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, '#save', 'click');

    expect((globalThis as any).logs).toEqual(['save']);
    (globalThis as any).logs = undefined;
  });

  it('a bubbling event keeps its target: a click on a button that its parent div handles gives the button', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <div
          id="toolbar"
          onClick$={(event) => {
            (globalThis as any).logs.push((event.target as Element | null)?.id);
          }}
        >
          <button id="save"></button>
        </div>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, '#save', 'click');

    expect((globalThis as any).logs).toEqual(['save']);
    (globalThis as any).logs = undefined;
  });

  it('a target in the payload replaces the default: a focusout with a target and a relatedTarget gives both to the handler', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <div
          id="date"
          onFocusOut$={(event) => {
            (globalThis as any).logs.push([
              (event.target as Element | null)?.id,
              (event.relatedTarget as Element | null)?.id,
            ]);
          }}
        >
          <input id="day" />
          <input id="year" />
        </div>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, '#date', 'focusout', {
      target: document.querySelector('#day'),
      relatedTarget: document.querySelector('#year'),
    });

    expect((globalThis as any).logs).toEqual([['day', 'year']]);
    (globalThis as any).logs = undefined;
  });

  it('a null target in the payload stays null: a click with { target: null } gives null', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <button
          id="save"
          onClick$={(event) => {
            (globalThis as any).logs.push(event.target);
          }}
        ></button>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, '#save', 'click', { target: null });

    expect((globalThis as any).logs).toEqual([null]);
    (globalThis as any).logs = undefined;
  });

  it('a window event gets no target from trigger: a resize through window:onResize$ gives null', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <button
          window:onResize$={(event) => {
            (globalThis as any).logs.push(event.target);
          }}
        ></button>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, null, 'w:resize');

    expect((globalThis as any).logs).toEqual([null]);
    (globalThis as any).logs = undefined;
  });

  it('a document event gets no target from trigger: DOMContentLoaded through document:onDOMContentLoaded$ gives null', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <button
          document:onDOMContentLoaded$={(event) => {
            (globalThis as any).logs.push(event.target);
          }}
        ></button>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, null, 'd:DOMContentLoaded');

    expect((globalThis as any).logs).toEqual([null]);
    (globalThis as any).logs = undefined;
  });

  it('a document event attribute is written once: a component rendering again keeps its new handler and leaves the attribute as the loader left it', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      const count = useSignal(0);
      const n = count.value;
      return (
        <button
          data-n={n}
          onClick$={() => count.value++}
          document:onCustom$={() => {
            (globalThis as any).logs.push(n);
          }}
        ></button>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    const button = document.querySelector('button')!;
    await trigger(document.body, 'button', 'click');
    await trigger(document.body, null, 'd:custom');
    expect((globalThis as any).logs).toEqual([1]);

    // The loader removes the attributes of events it scans for, like qinit.
    button.removeAttribute('q-d:custom');
    await trigger(document.body, 'button', 'click');

    expect(button.getAttribute('data-n')).toBe('2');
    expect(button.hasAttribute('q-d:custom')).toBe(false);
    (globalThis as any).logs = undefined;
  });

  it('a document event handler added on a later render gets its attribute, so the loader finds it', async () => {
    const Cmp = component$(() => {
      const count = useSignal(0);
      return (
        <button
          onClick$={() => count.value++}
          document:onCustom$={count.value ? [$(() => {})] : []}
        ></button>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    const button = document.querySelector('button')!;
    // The loader removes the attributes of events it scans for, like qinit.
    button.removeAttribute('q-d:custom');
    await trigger(document.body, 'button', 'click');

    expect(button.hasAttribute('q-d:custom')).toBe(true);
  });

  it('a lifecycle event has no target, as the loader never dispatches it: a qvisible gives null', async () => {
    (globalThis as any).logs = [];
    const Cmp = component$(() => {
      return (
        <div
          onQVisible$={(event) => {
            (globalThis as any).logs.push(event.target);
          }}
        ></div>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    await trigger(document.body, 'div', 'qvisible');

    expect((globalThis as any).logs).toEqual([null]);
    (globalThis as any).logs = undefined;
  });

  it("an event settles without waiting for other events' pending handlers: a click on an element with no handler settles while another click's handler is pending", async () => {
    holdPendingClick();
    const Cmp = component$(() => {
      return (
        <>
          <button id="pending" onClick$={() => (globalThis as any).pendingClick}></button>
          <p id="no-handler"></p>
        </>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    void trigger(document.body, '#pending', 'click');

    expect(await settlesWithin(trigger(document.body, '#no-handler', 'click'))).toBe('settled');
  });

  it('a second button runs both click handlers while the first button is still pending', async () => {
    (globalThis as any).logs = [];
    holdPendingClick();
    const Cmp = component$(() => {
      return (
        <>
          <button
            id="pending"
            onClick$={async () => {
              await (globalThis as any).pendingClick;
              (globalThis as any).logs.push('pending');
            }}
          ></button>
          <button
            id="deferred"
            onClick$={[
              $(async () => {
                (globalThis as any).logs.push('first');
              }),
              $(() => {
                (globalThis as any).logs.push('deferred');
              }),
            ]}
          ></button>
        </>
      );
    });

    const { document } = await render(<Cmp />, { debug });
    const pending = trigger(document.body, '#pending', 'click');
    const deferred = trigger(document.body, '#deferred', 'click');

    expect(await settlesWithin(deferred)).toBe('settled');
    expect((globalThis as any).logs).toEqual(['first', 'deferred']);

    (globalThis as any).releasePendingClick();
    await pending;
    expect((globalThis as any).logs).toEqual(['first', 'deferred', 'pending']);
    (globalThis as any).logs = undefined;
  });

  it('awaits handlers in the same onClick$ array in order', async () => {
    holdPendingClick();
    const Cmp = component$(() => (
      <div
        onClick$={(_, parent) => {
          parent.setAttribute('seen', 'true');
        }}
      >
        <button
          onClick$={[
            $(() => (globalThis as any).pendingClick),
            $((_, button) => {
              button.textContent = 'done';
            }),
          ]}
        />
      </div>
    ));

    const { document } = await render(<Cmp />, { debug });
    const button = document.querySelector('button')!;
    const click = trigger(document.body, button, 'click');
    await expect.poll(() => button.parentElement!.getAttribute('seen')).toBe('true');
    expect(await settlesWithin(click)).toBe('still pending');
    expect(button.textContent).toBe('');

    (globalThis as any).releasePendingClick();
    await click;
    expect(button.textContent).toBe('done');
  });
});

it('runs both synchronous child click handlers before the parent reads their result', async () => {
  const Cmp = component$(() => (
    <div
      onClick$={(event, parent) => {
        parent.setAttribute('seen', (event.target as Element).textContent!);
      }}
    >
      <button
        onClick$={[
          $((_, button) => {
            button.textContent = 'first';
          }),
          $((_, button) => {
            button.textContent += ' second';
          }),
        ]}
      />
    </div>
  ));

  const { document } = await ssrRenderToDom(<Cmp />, { debug });
  expect(document.querySelector('button')!.getAttribute('q-e:click')?.split('|')).toHaveLength(2);
  await trigger(document.body, 'button', 'click');
  expect(document.querySelector('div')!.getAttribute('seen')).toBe('first second');
});

it('runs microtasks scheduled by a chunk handler before starting the next chunk handler', async () => {
  const Cmp = component$(() => (
    <button
      onClick$={[
        $((_, button) => {
          queueMicrotask(() => {
            button.textContent = 'ready';
          });
        }),
        $((_, button) => {
          button.setAttribute('seen', button.textContent!);
        }),
      ]}
    />
  ));

  const { document } = await ssrRenderToDom(<Cmp />, { debug });
  const button = document.querySelector('button')!;
  await trigger(document.body, button, 'click');
  expect(button.getAttribute('seen')).toBe('ready');
});

describe('domRender: events', () => {
  it("an event settles once its own handlers are done: a click whose handler finished settles while another click's handler is pending", async () => {
    holdPendingClick();
    const Cmp = component$(() => {
      const count = useSignal(0);
      return (
        <>
          <button id="pending" onClick$={() => (globalThis as any).pendingClick}></button>
          <button id="count" onClick$={() => count.value++}>
            {count.value}
          </button>
        </>
      );
    });

    const { document } = await domRender(<Cmp />, { debug });
    void trigger(document.body, '#pending', 'click');

    expect(await settlesWithin(trigger(document.body, '#count', 'click'))).toBe('settled');
    expect(document.querySelector('#count')!.textContent).toBe('1');
  });

  it('an async handler settles the event when it resolves: a click whose async handler resolves settles while an earlier one is still pending', async () => {
    (globalThis as any).logs = [];
    holdPendingClick();
    const Cmp = component$(() => {
      return (
        <>
          <button id="pending" onClick$={() => (globalThis as any).pendingClick}></button>
          <button
            id="async"
            onClick$={async () => {
              (globalThis as any).logs.push('async');
            }}
          ></button>
        </>
      );
    });

    const { document } = await domRender(<Cmp />, { debug });
    void trigger(document.body, '#pending', 'click');

    expect(await settlesWithin(trigger(document.body, '#async', 'click'))).toBe('settled');
    expect((globalThis as any).logs).toEqual(['async']);
    (globalThis as any).logs = undefined;
  });

  it("a failing handler's error still reaches the error boundary: a click whose handler throws sets the boundary's error while another click's handler is pending", async () => {
    holdPendingClick();
    const Cmp = component$(() => {
      return (
        <>
          <button id="pending" onClick$={() => (globalThis as any).pendingClick}></button>
          <button
            id="failing"
            onClick$={async () => {
              throw new Error('refused');
            }}
          ></button>
        </>
      );
    });

    const { document } = await domRender(
      <ErrorProvider>
        <Cmp />
      </ErrorProvider>,
      { debug }
    );
    void trigger(document.body, '#pending', 'click');

    expect(await settlesWithin(trigger(document.body, '#failing', 'click'))).toBe('settled');
    expect(ErrorProvider.error?.message).toBe('refused');
  });
});
