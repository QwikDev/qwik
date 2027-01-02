import { countRun } from '../runs';
import { component$, useComputed$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const count = useSignal(1);
  const double = useComputed$(() => count.value * 2);
  const logged = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/write-then-read">
      <h2>write a signal, then read a computed subscribed to it</h2>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          count.value++;
          logged.value += `${double.value}`;
        }}
      >
        Count
      </button>
      <span>{double.value}</span>
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </section>
  );
});
