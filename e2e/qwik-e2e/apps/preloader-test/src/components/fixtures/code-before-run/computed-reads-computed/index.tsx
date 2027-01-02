import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Totals } from './totals';

export default component$(() => {
  const qty = useSignal(1);
  const subtotal = useComputed$(() => qty.value * 2);
  return (
    <section class="fixture" data-fixture="code-before-run/computed-reads-computed">
      <h2>a handler reading a computed that reads another computed</h2>
      <Totals qty={qty} subtotal={subtotal} />
    </section>
  );
});
