import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

const products = [{ id: 'mug', name: 'Mug' }];

export const useProduct = routeLoader$(({ params, error }) => {
  const product = products.find((p) => p.id === params.id);
  if (!product) {
    throw error(404, 'Product not found');
  }
  return product;
});

export default component$(() => {
  const product = useProduct();
  return <h1>{product.value.name}</h1>;
});
