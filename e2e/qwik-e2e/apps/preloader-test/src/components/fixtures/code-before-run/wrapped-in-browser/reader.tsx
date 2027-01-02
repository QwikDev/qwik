import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';
import { countRun } from '../runs';

export const Reader = component$<{ data: { doubled: ReadonlySignal<number> } }>((props) => {
  const logged = useSignal('');
  return (
    <>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          logged.value = `${props.data.doubled.value}`;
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
