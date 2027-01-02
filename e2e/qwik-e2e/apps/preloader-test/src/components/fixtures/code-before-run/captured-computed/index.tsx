import { countRun } from '../runs';
import { useDouble } from '../use-double';
import { component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const count = useSignal(1);
  const double = useDouble(count);
  const logged = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/captured-computed">
      <h2>write a signal, then read a computed made in another file</h2>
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
