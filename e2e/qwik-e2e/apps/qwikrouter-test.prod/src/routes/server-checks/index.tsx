import { component$ } from '@qwik.dev/core';
import { Form, Link, routeAction$ } from '@qwik.dev/router';

export const useSwitchAccount = routeAction$((_data, { cookie }) => {
  cookie.set('server-checks-role', 'admin', { path: '/' });
});

export default component$(() => (
  <div>
    <h1 id="server-checks-home">Server checks</h1>
    <Link href="/qwikrouter-test.prod/server-checks/nope/" prefetch={false}>
      Missing page
    </Link>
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
    <Form action={useSwitchAccount()} onSubmitCompleted$={(_, form) => (form.hidden = true)}>
      <button>Switch account</button>
    </Form>
  </div>
));
