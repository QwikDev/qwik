import { component$ } from '@qwik.dev/core';
import { Link, useNavigate } from '@qwik.dev/router';

export default component$(() => {
  const nav = useNavigate();
  return (
    <>
      <h1 id="rewrite-spa-source">rewrite spa: source</h1>
      <Link href="/qwikrouter-test/rewrite-spa/pretty/" data-test-link="rewrite-spa-pretty">
        pretty URL, no route of its own, rewritten to a different route
      </Link>
      <Link
        href="/qwikrouter-test/rewrite-spa/pretty-cached/"
        data-test-link="rewrite-spa-pretty-cached"
      >
        second pretty URL, same target
      </Link>
      <Link href="/qwikrouter-test/rewrite-spa/declared/" data-test-link="rewrite-spa-declared">
        declared rewrite to the target
      </Link>
      <Link
        href="/qwikrouter-test/rewrite-spa/redirect-only/#part"
        data-test-link="rewrite-spa-redirect-hash"
      >
        onGet-only route, with a hash
      </Link>
      <Link
        href="/qwikrouter-test/rewrite-spa/target/#part"
        data-test-link="rewrite-spa-target-hash"
      >
        the target, with a hash
      </Link>
      <Link
        href="/qwikrouter-test/rewrite-spa/pretty/#part"
        data-test-link="rewrite-spa-pretty-hash"
      >
        pretty URL, with a hash
      </Link>
      <button
        onClick$={() => nav('/qwikrouter-test/rewrite-spa/redirect-only/#')}
        data-test-link="rewrite-spa-redirect-empty-hash"
      >
        onGet-only route, with an empty hash
      </button>
    </>
  );
});
