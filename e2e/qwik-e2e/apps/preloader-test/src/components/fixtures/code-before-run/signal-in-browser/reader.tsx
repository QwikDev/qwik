import { component$, useSignal, type ReadonlySignal, type Signal } from '@qwik.dev/core';
import { countRun } from '../runs';

export const Reader = component$<{ slot: Signal<ReadonlySignal<number> | null> }>((props) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          logged.value = `${props.slot.value?.value}`;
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
