import { component$, useComputed$, useSignal, type ReadonlySignal } from '@qwik.dev/core';

export const Late = component$((props: { registry: { total: ReadonlySignal<number> | null } }) => {
  const n = useSignal(3);
  const total = useComputed$(() => n.value * 3);
  props.registry.total = total;
  return <span data-testid="late">late</span>;
});
