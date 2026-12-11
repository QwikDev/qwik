import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ cookie, redirect, cacheControl, headers }) => {
  if (!cookie.has('server-checks-role')) {
    throw redirect(302, '/qwikrouter-test.prod/server-checks/');
  }
  cacheControl({ private: true, maxAge: 30 });
  // Tells the tests which answers came from the server and which from the browser's cache.
  headers.set('X-Answered-At', String(Date.now()));
};

export default component$(() => <h1 id="server-checks-password">Change password</h1>);
