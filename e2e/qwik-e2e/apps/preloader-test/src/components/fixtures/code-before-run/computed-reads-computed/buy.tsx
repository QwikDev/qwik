import { component$, useSignal, type ReadonlySignal, type Signal } from '@qwik.dev/core';
import { countRun } from '../runs';

export const Buy = component$<{ qty: Signal<number>; total: ReadonlySignal<number> }>((props) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          props.qty.value = 2;
          logged.value = `${props.total.value}`;
        }}
      >
        Buy two
      </button>
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </>
  );
});
