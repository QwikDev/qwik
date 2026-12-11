import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';
import { countRun } from '../runs';

export const Reader = component$<{ total: ReadonlySignal<number> }>((props) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          logged.value = `${props.total.value}`;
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
