import { component$, useSignal } from '@qwik.dev/core';
import { Form, Link, routeAction$, useNavigate } from '@qwik.dev/router';

export const useSave = routeAction$(() => ({ saved: true }));

const NavButton = component$(() => {
  const nav = useNavigate();
  const result = useSignal('');
  return (
    <>
      <button
        id="server-checks-nav-button"
        onClick$={async () => {
          await nav('/qwikrouter-test/server-checks/sign-in/');
          result.value = 'settled';
        }}
      >
        Sign in with nav()
      </button>
      <output id="server-checks-nav-result">{result.value}</output>
    </>
  );
});

const SaveForm = component$(() => {
  const save = useSave();
  return (
    <>
      <Form action={save}>
        <button id="server-checks-save">Save</button>
      </Form>
      <button id="server-checks-save-handler" onClick$={() => save.submit()}>
        Save from a handler
      </button>
      <output id="server-checks-saved">{save.value?.saved ? 'saved' : ''}</output>
    </>
  );
});

export default component$(() => (
  <div>
    <h1 id="server-checks-home">Server checks</h1>
    <Link href="#section" prefetch={false}>
      Jump to section
    </Link>
    <NavButton />
    <SaveForm />
    <Link href="/qwikrouter-test/server-checks/streamed/" prefetch={false}>
      Streamed page
    </Link>
    <Link
      id="server-checks-item-link"
      href="/qwikrouter-test/server-checks/item/1/"
      prefetch={false}
    >
      Item 1
    </Link>
    <Link href="/qwikrouter-test/server-checks/item/external/" prefetch={false}>
      Restricted item
    </Link>
    <Link
      id="server-checks-gone-link"
      href="/qwikrouter-test/server-checks/item/gone/"
      prefetch={false}
    >
      An item that is gone
    </Link>
    <Link
      id="server-checks-sign-in-link"
      href="/qwikrouter-test/server-checks/sign-in/"
      prefetch={false}
    >
      Sign in
    </Link>
    <Link
      id="server-checks-settings-link"
      href="/qwikrouter-test/server-checks/settings/"
      prefetch={false}
    >
      Settings
    </Link>
    <Link id="server-checks-chain-link" href="/qwikrouter-test/server-checks/a/" prefetch={false}>
      A chain of redirects
    </Link>
    <Link href="/qwikrouter-test/server-checks/x/" prefetch={false}>
      A redirect loop
    </Link>
    <Link
      id="server-checks-hops-link"
      href="/qwikrouter-test/server-checks/hops/20/"
      prefetch={false}
    >
      A chain of 20 redirects
    </Link>
    <Link
      id="server-checks-admin-link"
      href="/qwikrouter-test/server-checks/admin/"
      prefetch={false}
    >
      Admin
    </Link>
    <Link
      id="server-checks-product-link"
      href="/qwikrouter-test/server-checks/product/"
      prefetch={false}
    >
      Product
    </Link>
    <Link href="/qwikrouter-test/server-checks/order/moved/" prefetch={false}>
      Moved order
    </Link>
    <Link href="/qwikrouter-test/server-checks/order/x/" prefetch={false}>
      Order loop
    </Link>
    <Link href="/qwikrouter-test/server-checks/order/external/" prefetch={false}>
      External order
    </Link>
    <Link href="/qwikrouter-test/server-checks/order/private/#details" prefetch={false}>
      Private order
    </Link>
    <Link
      id="server-checks-glossary-link"
      href="/qwikrouter-test/server-checks/glossary/"
      prefetch={false}
    >
      Glossary
    </Link>
    <Link
      id="server-checks-endpoint-link"
      href="/qwikrouter-test/api/builder.io/oss.json/"
      prefetch={false}
    >
      A JSON endpoint
    </Link>
    <h2 id="section">Section</h2>
  </div>
));
