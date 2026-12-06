import { countRun } from '../runs';
import { component$, useSignal, type ReadonlySignal, type Signal } from '@qwik.dev/core';

export const Reader = component$((props: { list: Signal<{ total: ReadonlySignal<number> }[]> }) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          logged.value += `${props.list.value[0]?.total.value}`;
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
