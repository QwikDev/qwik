import { component$, useComputed$, useStore } from '@qwik.dev/core';
import { Filter } from './filter';
import { Row } from './row';
import type { ListStore } from './types';

export default component$(() => {
  const store = useStore<ListStore>({
    filter: '',
    rows: Array.from({ length: 50 }, (_, id) => ({ id, name: `product ${id}` })),
  });
  const total = useComputed$(() => store.rows.length);
  return (
    <section class="fixture" data-fixture="computeds/shared-store">
      <h2>row tasks sharing a store</h2>
      <Filter store={store} />
      <output data-testid="total">{total.value}</output>
      <ul>
        {store.rows.map((row, index) => (
          <Row key={row.id} store={store} index={index} />
        ))}
      </ul>
    </section>
  );
});
