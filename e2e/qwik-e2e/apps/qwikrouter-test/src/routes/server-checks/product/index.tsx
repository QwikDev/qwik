import { component$, Pending, useSignal } from '@qwik.dev/core';
import { Link, routeLoader$, type DocumentHead } from '@qwik.dev/router';

export const useProduct = routeLoader$(() => ({ name: 'Lamp' }), {
  id: 'server-checks-product',
  blocking: true,
});

export const useRecommendations = routeLoader$(() => 'Shade', {
  id: 'server-checks-recommendations',
});

const ProductName = component$(() => {
  const product = useProduct();
  return <p id="server-checks-product-name">{product.value.name}</p>;
});

const Recommendations = component$(() => {
  const recommendations = useRecommendations();
  return <p id="server-checks-recommendations">{recommendations.value}</p>;
});

// Reads the product only once it is opened, after the page has rendered.
const ProductDetails = component$(() => {
  const product = useProduct();
  return <p id="server-checks-product-details">{product.value.name}</p>;
});

export default component$(() => {
  const open = useSignal(false);
  return (
    <div>
      <h1 id="server-checks-product">Product</h1>
      <Link
        id="server-checks-order-link"
        href="/qwikrouter-test/server-checks/order/7/"
        prefetch={false}
      >
        Order 7
      </Link>
      <button id="server-checks-product-details-button" onClick$={() => (open.value = true)}>
        Details
      </button>
      {open.value && <ProductDetails />}
      <Pending fallback$={() => <p id="server-checks-product-loading">Loading</p>} delay={0}>
        <ProductName />
      </Pending>
      <Pending
        fallback$={() => <p id="server-checks-recommendations-loading">Loading</p>}
        delay={0}
      >
        <Recommendations />
      </Pending>
    </div>
  );
});

export const head: DocumentHead = ({ resolveValue }) => ({
  title: resolveValue(useProduct).name,
});
