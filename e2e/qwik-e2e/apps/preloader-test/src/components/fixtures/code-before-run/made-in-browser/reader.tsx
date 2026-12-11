import { countRun } from '../runs';
import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';

export const Reader = component$(
  (props: { registry: { total: ReadonlySignal<number> | null } }) => {
    const logged = useSignal('');
    return (
      <>
        <button
          data-testid="trigger"
          onClick$={() => {
            countRun();
            logged.value += `${props.registry.total?.value}`;
          }}
        >
          Read
        </button>
        <output data-testid="result" data-done={logged.value ? '' : undefined}>
          {logged.value}
        </output>
      </>
    );
  }
);
