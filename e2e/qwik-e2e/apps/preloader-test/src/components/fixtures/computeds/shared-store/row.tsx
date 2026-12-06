import { component$, useSignal, useTask$ } from '@qwik.dev/core';
import type { Counts, ListStore } from './types';

export const Row = component$((props: { store: ListStore; index: number }) => {
  const hidden = useSignal(false);
  useTask$(({ track }) => {
    const filter = track(() => props.store.filter);
    const counts = globalThis as Counts;
    counts.taskRuns = (counts.taskRuns ?? 0) + 1;
    hidden.value = !props.store.rows[props.index].name.includes(filter);
  });
  return <li hidden={hidden.value}>{props.store.rows[props.index].name}</li>;
});
