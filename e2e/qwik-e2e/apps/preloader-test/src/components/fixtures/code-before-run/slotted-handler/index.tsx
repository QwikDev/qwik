import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Outer } from './outer';

export default component$(() => {
  const n = useSignal(1);
  const total = useComputed$(() => n.value * 3, { serializationStrategy: 'never' });
  return (
    <section class="fixture" data-fixture="code-before-run/slotted-handler">
      <h2>a slotted handler reads a restored computed its parent holds</h2>
      <Outer total={total} />
    </section>
  );
});
