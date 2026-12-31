import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => (
  <Link id="slow-link" href="/qwikrouter-test/slow-view-transition/slow/" prefetch={false}>
    Slow
  </Link>
));
