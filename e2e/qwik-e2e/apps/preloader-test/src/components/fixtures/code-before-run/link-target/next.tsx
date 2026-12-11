import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Reader } from './reader';

export const Next = component$(() => {
  const n = useSignal(1);
  const total = useComputed$(() => n.value * 3, { serializationStrategy: 'never' });
  return (
    <section class="fixture" data-fixture="code-before-run/link-target-next">
      <h2>a page reached by a link, reading a computed</h2>
      <Reader total={total} />
    </section>
  );
});
