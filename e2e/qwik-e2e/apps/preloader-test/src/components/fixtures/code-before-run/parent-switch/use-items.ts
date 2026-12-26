import { useComputed$, type Signal } from '@qwik.dev/core';

export const useItems = (n: Signal<number>) => ({
  cart: {
    name: 'cart',
    count: useComputed$(() => n.value + 1, { serializationStrategy: 'never' }),
  },
  wishlist: {
    name: 'wishlist',
    count: useComputed$(() => n.value + 2, { serializationStrategy: 'never' }),
  },
});
