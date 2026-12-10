import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => (
  <div>
    <h1 id="server-checks-home">Server checks</h1>
    <Link id="server-checks-password-link" href="/qwikrouter-test.prod/server-checks/password/">
      Change password
    </Link>
    <Link
      id="server-checks-password-js-link"
      href="/qwikrouter-test.prod/server-checks/password/"
      prefetch="js"
    >
      Change password, bundles only
    </Link>
    <Link id="server-checks-account-link" href="/qwikrouter-test.prod/server-checks/account/">
      Account
    </Link>
    <Link id="server-checks-sign-out-link" href="/qwikrouter-test.prod/server-checks/sign-out/">
      Sign out
    </Link>
  </div>
));
