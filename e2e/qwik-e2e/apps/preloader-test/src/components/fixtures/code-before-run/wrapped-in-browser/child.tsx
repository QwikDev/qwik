import { component$, createComputed$, type Signal } from '@qwik.dev/core';
import { Reader } from './reader';

export const Child = component$<{ n: Signal<number> }>((props) => {
  const data = { doubled: createComputed$(() => props.n.value * 2) };
  return <Reader data={data} />;
});
