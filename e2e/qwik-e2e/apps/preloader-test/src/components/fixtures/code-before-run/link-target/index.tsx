import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => (
  <section class="fixture" data-fixture="code-before-run/link-target">
    <h2>a page with a link to a page reading a computed</h2>
    <Link
      href="/code-before-run/link-target/next/"
      prefetchBundles="off"
      prefetchData="off"
      data-testid="link-next"
    >
      Next page
    </Link>
  </section>
));
