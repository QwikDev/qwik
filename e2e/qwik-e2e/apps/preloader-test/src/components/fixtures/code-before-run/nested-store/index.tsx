import { countRun } from '../runs';
import { component$, useComputed$, useSignal, useStore } from '@qwik.dev/core';

export default component$(() => {
  const rows = useStore([{ qty: 1 }, { qty: 2 }]);
  const total = useComputed$(() => rows.reduce((sum, row) => sum + row.qty, 0));
  const store = useStore({ rows, total });
  const logged = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/nested-store">
      <h2>write a nested store object, then read a computed fed by it</h2>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          store.rows[0].qty = 3;
          logged.value += `${store.total.value}`;
        }}
      >
        Set
      </button>
      <span>{total.value}</span>
      <output data-testid="result" data-done={logged.value ? '' : undefined}>
        {logged.value}
      </output>
    </section>
  );
});
