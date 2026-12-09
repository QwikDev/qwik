import { component$, Pending } from '@qwik.dev/core';
import { routeLoader$, type DocumentHead } from '@qwik.dev/router';

export const useProduct = routeLoader$(() => ({ name: 'Lamp' }), { id: 'server-checks-product' });

export const useRecommendations = routeLoader$(() => 'Shade', {
  id: 'server-checks-recommendations',
  blockSSR: false,
});

const ProductName = component$(() => {
  const product = useProduct();
  return <p id="server-checks-product-name">{product.value.name}</p>;
});

const Recommendations = component$(() => {
  const recommendations = useRecommendations();
  return <p id="server-checks-recommendations">{recommendations.value}</p>;
});

export default component$(() => (
  <div>
    <h1 id="server-checks-product">Product</h1>
    <Pending fallback$={() => <p id="server-checks-product-loading">Loading</p>} delay={0}>
      <ProductName />
    </Pending>
    <Pending fallback$={() => <p id="server-checks-recommendations-loading">Loading</p>} delay={0}>
      <Recommendations />
    </Pending>
  </div>
));

export const head: DocumentHead = ({ resolveValue }) => ({
  title: resolveValue(useProduct).name,
});
