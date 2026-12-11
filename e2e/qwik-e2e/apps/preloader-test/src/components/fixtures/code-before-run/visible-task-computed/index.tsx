import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Shown } from './shown';

export default component$(() => {
  const count = useSignal(2);
  const double = useComputed$(() => count.value * 2, { serializationStrategy: 'never' });
  return (
    <section class="fixture" data-fixture="code-before-run/visible-task-computed">
      <h2>a visible task reading a computed</h2>
      <div class="spacer" />
      <Shown double={double} />
    </section>
  );
});
