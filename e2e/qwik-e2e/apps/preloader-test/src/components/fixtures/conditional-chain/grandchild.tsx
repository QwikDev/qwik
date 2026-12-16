import { component$, useComputed$, useContext, useSignal, useTask$ } from '@qwik.dev/core';
import { CartCtx } from './context';
import { clamp } from './grandchild-helpers';

export const Grandchild = component$((props: { items: number; label: string }) => {
  const cart = useContext(CartCtx);
  const quantity = useSignal(props.items);
  const capped = useComputed$(() => clamp(quantity.value, 0, 5));
  useTask$(({ track }) => {
    track(capped);
    cart.items = clamp(capped.value, 0, 5);
  });
  return (
    <div>
      <p>
        {props.label} quantity: {capped.value}
      </p>
      <button onClick$={() => quantity.value++}>Add</button>
    </div>
  );
});
