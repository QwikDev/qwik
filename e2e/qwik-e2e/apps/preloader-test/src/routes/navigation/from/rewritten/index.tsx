import { component$ } from '@qwik.dev/core';
import { Link, type DocumentHead } from '@qwik.dev/router';

export default component$(() => (
  <section class="fixture" data-fixture="navigation/from-rewritten">
    <Link href="/navigation/pretty/">small page, at a URL the server rewrites</Link>
  </section>
));

export const head: DocumentHead = { title: 'navigation from (rewritten URL)' };
