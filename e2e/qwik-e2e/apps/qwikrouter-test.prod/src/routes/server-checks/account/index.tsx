import { component$ } from '@qwik.dev/core';
import { routeLoader$, type RequestHandler } from '@qwik.dev/router';

// Sets no cacheControl(), so every navigation here asks the server.
export const onGet: RequestHandler = ({ cookie, redirect }) => {
  if (!cookie.has('server-checks-role')) {
    throw redirect(302, '/qwikrouter-test.prod/server-checks/');
  }
};

export const useRole = routeLoader$(
  ({ cookie, redirect }) => {
    const role = cookie.get('server-checks-role')?.value;
    if (role === 'guest') {
      throw redirect(302, '/qwikrouter-test.prod/loaders/child/');
    }
    return role;
  },
  { id: 'account-role', cacheControl: { noStore: true }, blocking: true }
);

export default component$(() => {
  const role = useRole();
  return <h1 id="server-checks-account">Account: {role.value}</h1>;
});
