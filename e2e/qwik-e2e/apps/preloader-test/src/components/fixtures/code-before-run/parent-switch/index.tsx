import { component$, useSignal } from '@qwik.dev/core';
import { Row } from './row';
import { useItems } from './use-items';

export default component$(() => {
  const n = useSignal(1);
  const { cart, wishlist } = useItems(n);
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
