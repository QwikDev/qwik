import { countRun } from '../runs';
import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';

export const Row = component$(
  (props: { item: { name: string; count: ReadonlySignal<number> } }) => {
    const logged = useSignal('');
    return (
      <>
        <span data-testid="row-name">{props.item.name}</span>
        <button
          data-testid="trigger"
          onClick$={() => {
            countRun();
            logged.value += `${props.item.name} ${props.item.count.value}`;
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
