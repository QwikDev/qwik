import { component$, Pending } from '@qwik.dev/core';
import { Link, routeLoader$, useNavigate } from '@qwik.dev/router';

export const useOrder = routeLoader$(
  ({ params, redirect, error }) => {
    if (params.id === 'private') {
      throw error(403, 'Private order');
    }
    if (params.id === 'deleted') {
      throw redirect(302, '/qwikrouter-test/server-checks/orders/');
    }
    return { id: params.id };
  },
  { id: 'server-checks-order', search: [] }
);

const OrderId = component$(() => {
  const order = useOrder();
  const nav = useNavigate();
  return (
    <>
      <p id="server-checks-order-id">{order.value.id}</p>
      <button onClick$={() => nav()}>Reload order</button>
      <button onClick$={() => order.invalidate(true)}>
        {order.pending ? 'Refreshing' : 'Refresh order'}
      </button>
    </>
  );
});

export default component$(() => (
  <div>
    <h1 id="server-checks-order">Order</h1>
    <Link href="?view=details" prefetch={false}>
      Details
    </Link>
    <Link href="/qwikrouter-test/server-checks/order/8/" prefetch={false}>
      Order 8
    </Link>
    <Pending fallback$={() => <p id="server-checks-order-loading">Loading</p>} delay={0}>
      <OrderId />
    </Pending>
  </div>
));
