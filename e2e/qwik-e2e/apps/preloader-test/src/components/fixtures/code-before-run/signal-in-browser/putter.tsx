import { component$, type ReadonlySignal, type Signal } from '@qwik.dev/core';

export const Putter = component$<{
  total: ReadonlySignal<number>;
  slot: Signal<ReadonlySignal<number> | null>;
}>((props) => {
  props.slot.value = props.total;
  return <span data-testid="put">put</span>;
});
