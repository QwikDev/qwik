import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ cookie, error }) => {
  if (cookie.get('server-checks-role')?.value !== 'admin') {
    throw error(403, 'Admins only');
  }
};

export default component$(() => <h1 id="server-checks-admin">Admin</h1>);
