import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';
import { countRun } from '../runs';

export const Row = component$<{ id: number; total: ReadonlySignal<number> }>((props) => {
  const logged = useSignal('');
  return (
    <div>
      <button
        data-testid={props.id === 2 ? 'trigger' : undefined}
        onClick$={() => {
          countRun();
          logged.value = `${props.total.value}`;
        }}
      >
        Row {props.id}
      </button>
      {logged.value && (
        <output data-testid="result" data-done="">
          {logged.value}
        </output>
      )}
    </div>
  );
});
