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
  const store = useStore<{ rows: Row[] }>({ rows: makeRows(100_000) });
  const clicks = useSignal(0);
  const shown = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/big-store-server">
      <h2>a handler capturing a 100,000-row store the server wrote</h2>
      <span data-testid="row-count">{store.rows.length}</span>
      <button
        data-testid="trigger"
        onClick$={() => {
          clicks.value++;
          shown.value = `${store.rows.length} rows, click ${clicks.value}`;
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
