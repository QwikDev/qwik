import { component$, Slot, useConstant, useSignal, type JSXOutput } from '@qwik.dev/core';
import { describe, expect, it } from 'vitest';
import { testRenderer } from '../test-utils';

const { name, render } = testRenderer;

describe(`${name}: reused JSXOutput slot (#9350)`, () => {
  it('preserves projected text after two keyed remounts', async () => {
    const Leaf = component$(() => (
      <span id="leaf">
        <Slot />
      </span>
    ));
    const Panel = component$<{ content: JSXOutput }>((props) => (
      <div id="panel">Panel content: "{props.content}"</div>
    ));
    const Parent = component$(() => {
      const content = useConstant((): JSXOutput => <Leaf>hello</Leaf>);
      const gen = useSignal(1);
      return (
        <div>
          <button id="remount" onClick$={() => gen.value++}>
            Remount {gen.value}
          </button>
          <Panel key={gen.value} content={content} />
        </div>
      );
    });
    const { container, cleanup, qwikLoader } = await render(Parent);
    try {
      expect(container.querySelector('#leaf')?.textContent).toBe('hello');
      for (let generation = 2; generation <= 3; generation++) {
        await qwikLoader?.dispatch(container.querySelector('#remount')!, 'click');
        expect.soft(container.querySelector('#remount')?.textContent).toBe(`Remount ${generation}`);
        expect.soft(container.querySelector('#leaf')?.textContent).toBe('hello');
        expect.soft(container.querySelector('#panel')?.textContent).toBe('Panel content: "hello"');
      }
    } finally {
      cleanup();
    }
  });
});
