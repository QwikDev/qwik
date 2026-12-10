import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ cookie, redirect }) => {
  if (!cookie.has('server-checks-role')) {
    throw redirect(302, '/qwikrouter-test.prod/server-checks/');
  }
};

export default component$(() => <h1 id="server-checks-password">Change password</h1>);
