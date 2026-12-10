import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

// Sets no cacheControl(), so every navigation here asks the server.
export const onGet: RequestHandler = ({ cookie, redirect }) => {
  if (!cookie.has('server-checks-role')) {
    throw redirect(302, '/qwikrouter-test.prod/server-checks/');
  }
};

export default component$(() => <h1 id="server-checks-account">Account</h1>);
