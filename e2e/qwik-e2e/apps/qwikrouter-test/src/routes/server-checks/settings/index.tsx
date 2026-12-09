import { component$ } from '@qwik.dev/core';
import { Link, type RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ cookie, headers, redirect }) => {
  // The answer depends on the session, so no cache may keep it.
  headers.set('Cache-Control', 'no-store');
  if (!cookie.has('server-checks-role')) {
    throw redirect(302, '/qwikrouter-test/server-checks/login/');
  }
};

export default component$(() => (
  <div>
    <h1 id="server-checks-settings">Settings</h1>
    <Link
      id="server-checks-settings-dashboard-link"
      href="/qwikrouter-test/server-checks/dashboard/"
      prefetch={false}
    >
      Dashboard
    </Link>
  </div>
));
