import {
  component$,
  useComputed$,
  useContextProvider,
  useSignal,
  useStore,
  useTask$,
} from '@qwik.dev/core';
import { Child } from './child';
import { CartCtx } from './context';
import { formatTotal } from './parent-helpers';
import { Teaser } from './teaser';

export default component$(() => {
  const open = useSignal(false);
  const cart = useStore({ items: 2, price: 9.5 });
  const total = useComputed$(() => cart.items * cart.price);
  useContextProvider(CartCtx, cart);
  const summary = useSignal('');
  useTask$(({ track }) => {
    summary.value = formatTotal(track(total));
  });
  return (
    <section class="fixture" data-fixture="conditional-chain">
      <h2>conditional chain</h2>
      <button data-testid="trigger" onClick$={() => (open.value = !open.value)}>
        Toggle cart
      </button>
      <p>{formatTotal(total.value)}</p>
      {open.value ? <Child label="Cart" /> : <Teaser />}
    </section>
  );
});
