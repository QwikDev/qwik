import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Row } from './row';
import { Switch } from './switch';

export default component$(() => {
  const n = useSignal(1);
  const cart = { name: 'cart', count: useSignal(2) };
  const wishlist = {
    name: 'wishlist',
    count: useComputed$(() => n.value + 2, { serializationStrategy: 'never' }),
  };
  const item = useSignal<'cart' | 'wishlist'>('cart');
  const current = item.value === 'cart' ? cart : wishlist;
  return (
    <section class="fixture" data-fixture="code-before-run/switched-to-restored">
      <h2>a row its parent switched to a restored computed</h2>
      <Switch item={item} />
      <Row item={current} />
    </section>
  );
});
