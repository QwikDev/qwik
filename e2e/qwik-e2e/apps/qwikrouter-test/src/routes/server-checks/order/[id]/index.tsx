import { component$, Pending } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useOrder = routeLoader$(
  ({ params, redirect }) => {
    if (params.id === 'deleted') {
      throw redirect(302, '/qwikrouter-test/server-checks/orders/');
    }
    return { id: params.id };
  },
  { id: 'server-checks-order' }
);

const OrderId = component$(() => {
  const order = useOrder();
  return <p id="server-checks-order-id">{order.value.id}</p>;
});

export default component$(() => (
  <div>
    <h1 id="server-checks-order">Order</h1>
    <Pending fallback$={() => <p id="server-checks-order-loading">Loading</p>} delay={0}>
      <OrderId />
    </Pending>
  </div>
));
