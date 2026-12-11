import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { ItemButton } from './item-button';

export default component$(() => {
  const n = useSignal(1);
  const count = useComputed$(() => n.value + 1, { serializationStrategy: 'never' });
  return (
    <section class="fixture" data-fixture="code-before-run/props-no-value">
      <h2>read a computed with no value inside props</h2>
      <ItemButton item={{ count }} />
    </section>
  );
});
