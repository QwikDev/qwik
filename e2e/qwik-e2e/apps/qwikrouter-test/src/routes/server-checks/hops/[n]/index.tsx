import { component$ } from '@qwik.dev/core';
import { Link, type RequestHandler } from '@qwik.dev/router';

// /hops/20/ redirects to /hops/19/ and so on, down to /hops/0/, which shows.
export const onGet: RequestHandler = ({ params, redirect }) => {
  const left = Number(params.n);
  if (left > 0) {
    throw redirect(302, `/qwikrouter-test/server-checks/hops/${left - 1}/`);
  }
};

export default component$(() => (
  <div>
    <h1 id="server-checks-hops">The last hop</h1>
    <Link
      id="server-checks-hops-settings-link"
      href="/qwikrouter-test/server-checks/settings/"
      prefetch={false}
    >
      Settings
    </Link>
  </div>
));
