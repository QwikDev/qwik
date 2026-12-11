import { component$ } from '@qwik.dev/core';
import { useLocation, type RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ params, redirect }) => {
  if (params.id === 'gone') {
    throw redirect(302, '/qwikrouter-test/server-checks/items/');
  }
};

export default component$(() => {
  const loc = useLocation();
  return <h1 id="server-checks-item">Item {loc.params.id}</h1>;
});
