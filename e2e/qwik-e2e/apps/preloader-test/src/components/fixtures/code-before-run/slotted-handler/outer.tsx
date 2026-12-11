import { component$, useSignal, type ReadonlySignal } from '@qwik.dev/core';
import { countRun } from '../runs';
import { ShowButton } from '../show-button';
import { Frame } from './frame';

export const Outer = component$<{ total: ReadonlySignal<number> }>((props) => {
  const shown = useSignal(false);
  const logged = useSignal('');
  return (
    <>
      <ShowButton shown={shown} />
      {shown.value && (
        <Frame>
          <button
            data-testid="trigger"
            onClick$={() => {
              countRun();
              logged.value = `${props.total.value}`;
            }}
          >
            Read
          </button>
        </Frame>
      )}
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </>
  );
});
