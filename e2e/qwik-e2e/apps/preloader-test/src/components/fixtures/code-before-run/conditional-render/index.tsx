import { component$, useSignal } from '@qwik.dev/core';
import { Cart } from './cart';
import { Wishlist } from './wishlist';

export default component$(() => {
  const open = useSignal<'none' | 'cart' | 'wishlist'>('none');
  return (
    <section class="fixture" data-fixture="code-before-run/conditional-render">
      <h2>a conditional with two sides</h2>
      <button data-testid="trigger" onClick$={() => (open.value = 'cart')}>
        Open the cart
      </button>
      {open.value === 'cart' ? <Cart /> : open.value === 'wishlist' ? <Wishlist /> : null}
    </section>
  );
});
