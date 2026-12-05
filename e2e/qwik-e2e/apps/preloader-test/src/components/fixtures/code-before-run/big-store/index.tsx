import { component$, useSignal, useStore } from '@qwik.dev/core';

type Row = { id: number; name: string; tags: string[]; owner: { id: number } };

const makeRows = (count: number): Row[] =>
  Array.from({ length: count }, (_, id) => ({
    id,
    name: `product ${id}`,
    tags: ['a', 'b'],
    owner: { id },
  }));

export default component$(() => {
  const store = useStore<{ rows: Row[] }>({ rows: [] });
  const shown = useSignal('');
  const renders = useSignal(0);
  const parity = renders.value % 2 ? 'odd' : 'even';
  return (
    <section class="fixture" data-fixture="code-before-run/big-store">
      <h2>a handler capturing a 10,000-row store</h2>
      <button data-testid="load-rows" onClick$={() => (store.rows = makeRows(10_000))}>
        Load rows
      </button>
      <span data-testid="row-count">{store.rows.length}</span>
      <span data-testid="parity">{parity}</span>
      <button
        data-testid="trigger"
        onClick$={() => {
          renders.value++;
          shown.value = `${store.rows.length} rows`;
        }}
      >
        Count
      </button>
      <output data-testid="result" data-done={shown.value ? '' : undefined}>
        {shown.value}
      </output>
    </section>
  );
});
