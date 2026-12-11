import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useItem = routeLoader$(({ params }) => params.id);

export default component$(() => {
  const item = useItem();
  return <h1 id="rewrite-prefetch-item">{item.value}</h1>;
});
