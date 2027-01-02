import { component$, Slot } from '@qwik.dev/core';
import { routeAction$, routeLoader$ } from '@qwik.dev/router';

// Builds the router recipe in packages/mcp/src/best-practices.ts; keep the two in sync.
export const useCartCount = routeLoader$(({ cookie }) => cookie.get('cart')?.number() || 0);

export const useAddToCart = routeAction$(
  (_, { cookie }) => {
    const count = (cookie.get('cart')?.number() || 0) + 1;
    cookie.set('cart', String(count), { path: '/' });
    return { count };
  },
  { invalidate: [useCartCount] }
);

export default component$(() => {
  const cartCount = useCartCount();
  return (
    <>
      <header id="cart-count">Cart: {cartCount.value}</header>
      <Slot />
    </>
  );
});
