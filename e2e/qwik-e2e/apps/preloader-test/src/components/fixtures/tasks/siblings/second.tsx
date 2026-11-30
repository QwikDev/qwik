import { component$, useSignal, useTask$, type Signal } from '@qwik.dev/core';

export const Second = component$<{ input: Signal<number> }>(({ input }) => {
  const out = useSignal(0);
  useTask$(() => {
    const n = input.value;
    out.value = n && n + 1;
  });
  return (
    <output data-testid="result" data-done={out.value ? '' : undefined}>
      {out.value}
    </output>
  );
});
