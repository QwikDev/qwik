import { component$, type Signal } from '@qwik.dev/core';

export const Switch = component$((props: { item: Signal<'cart' | 'wishlist'> }) => (
  <button data-testid="switch" onClick$={() => (props.item.value = 'wishlist')}>
    Switch to the wishlist
  </button>
));
