import { component$, useComputed$, useContext, useSignal, useTask$ } from '@qwik.dev/core';
import { pluralize } from './child-helpers';
import { CartCtx } from './context';
import { Grandchild } from './grandchild';
import { Summary } from './summary';

export const Child = component$((props: { label: string }) => {
  const cart = useContext(CartCtx);
  const expanded = useSignal(false);
  const count = useComputed$(() => pluralize(cart.items, 'item'));
  const rows = useSignal('');
  useTask$(({ track }) => {
    track(expanded);
    rows.value = pluralize(cart.items, 'row');
  });
  return (
    <div>
      <h3>{props.label}</h3>
      <output data-testid="result" data-done="">
        {count.value}
      </output>
      <button onClick$={() => (expanded.value = !expanded.value)}>Details</button>
      {expanded.value ? <Grandchild items={cart.items} label={props.label} /> : <Summary />}
    </div>
  );
});
