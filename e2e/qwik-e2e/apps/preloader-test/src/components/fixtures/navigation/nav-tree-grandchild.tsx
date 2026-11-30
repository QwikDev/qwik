import { component$, useSignal, useTask$, type ReadonlySignal } from '@qwik.dev/core';

export const NavTreeGrandchild = component$<{ input: ReadonlySignal<number> }>(({ input }) => {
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
