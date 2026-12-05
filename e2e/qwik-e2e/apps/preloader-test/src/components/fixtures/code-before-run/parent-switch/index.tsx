import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Row } from './row';

export default component$(() => {
  const n = useSignal(1);
  const cart = {
    name: 'cart',
    count: useComputed$(() => n.value + 1, { serializationStrategy: 'never' }),
  };
  const wishlist = {
    name: 'wishlist',
    count: useComputed$(() => n.value + 2, { serializationStrategy: 'never' }),
  };
  const item = useSignal<'cart' | 'wishlist'>('cart');
  const current = item.value === 'cart' ? cart : wishlist;
  return (
    <section class="fixture" data-fixture="code-before-run/parent-switch">
      <h2>a row whose parent switched its item</h2>
      <button data-testid="switch" onClick$={() => (item.value = 'wishlist')}>
        Switch to the wishlist
      </button>
      <Row item={current} />
    </section>
  );
});
