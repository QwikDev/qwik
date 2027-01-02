import { countRun } from '../runs';
import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';

export const ItemButton = component$((props: { item: { count: ReadonlySignal<number> } }) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          logged.value += `${props.item.count.value}`;
        }}
      >
        Read
      </button>
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </>
  );
});
