import { component$, useSignal, type ReadonlySignal, type Signal } from '@qwik.dev/core';
import { countRun } from '../runs';

export const Child = component$<{
  store: { deep: { total: ReadonlySignal<number> } };
  count: Signal<number>;
}>((props) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          props.count.value++;
          logged.value = `${props.store.deep.total.value}`;
        }}
      >
        Count
      </button>
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </>
  );
});
