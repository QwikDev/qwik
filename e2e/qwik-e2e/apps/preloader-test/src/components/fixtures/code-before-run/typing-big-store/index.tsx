import { component$, useComputed$, useStore } from '@qwik.dev/core';
import { Search, type BigStore } from './search';

export default component$(() => {
  const store = useStore<BigStore>({ label: 'products', query: '', rows: [] });
  const labelLength = useComputed$(() => store.label.length);
  return (
    <section class="fixture" data-fixture="code-before-run/typing-big-store">
      <h2>typing with a big store</h2>
      <Search store={store} />
      <output data-testid="label-length">{labelLength.value}</output>
      <output data-testid="row-count">{store.rows.length}</output>
      <output data-testid="result">{store.query}</output>
    </section>
  );
});
