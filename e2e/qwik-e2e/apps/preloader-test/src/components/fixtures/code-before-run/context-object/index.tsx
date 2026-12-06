import { countRun } from '../runs';
import { component$, useComputed$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const count = useSignal(1);
  const double = useComputed$(() => count.value * 2);
  const ctx = { app: { count } };
  const logged = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/context-object">
      <h2>write a signal two levels into an object, then read a computed</h2>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          ctx.app.count.value++;
          logged.value = `${ctx.app.count.value} ${double.value}`;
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
