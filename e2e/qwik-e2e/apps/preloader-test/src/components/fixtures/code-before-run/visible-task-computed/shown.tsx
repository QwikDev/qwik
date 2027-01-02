import { component$, useSignal, useVisibleTask$, type ReadonlySignal } from '@qwik.dev/core';
import { countTaskRun } from '../runs';

export const Shown = component$<{ double: ReadonlySignal<number> }>(({ double }) => {
  const shown = useSignal('');
  useVisibleTask$(() => {
    countTaskRun();
    shown.value = `${double.value}`;
  });
  return (
    <>
      <p data-testid="shown">a visible task</p>
      <output data-testid="result" data-done={shown.value ? '' : undefined}>
        {shown.value}
      </output>
    </>
  );
});
