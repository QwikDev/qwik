import { component$, useSignal } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useItems = routeLoader$(() => ({
  items: ['a', 'b'],
  padding: 'large-loader-value'.repeat(100),
}));

export default component$(() => {
  const items = useItems().value;
  const count = useSignal(0);
  const clicks = count.value;
  return (
    <button id="items-button" onClick$={() => count.value++}>
      {items.items.length} items, {clicks} clicks
    </button>
  );
});
