import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

const products = [{ id: 'mug', name: 'Mug' }];

export const useProduct = routeLoader$(({ params, fail }) => {
  const product = products.find((p) => p.id === params.id);
  if (!product) {
    return fail(404, { message: 'Product not found' });
  }
  return product;
});

export default component$(() => {
  const product = useProduct();
  return product.value.failed ? <p>{product.value.message}</p> : <h1>{product.value.name}</h1>;
});
