import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => (
  <div>
    <h1 id="server-checks-home">Server checks</h1>
    <Link
      id="server-checks-item-link"
      href="/qwikrouter-test/server-checks/item/1/"
      prefetch={false}
    >
      Item 1
    </Link>
    <Link
      id="server-checks-gone-link"
      href="/qwikrouter-test/server-checks/item/gone/"
      prefetch={false}
    >
      An item that is gone
    </Link>
  </div>
));
