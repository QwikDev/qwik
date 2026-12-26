import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => {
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
      <Link href="/qwikrouter-test/rewrite-spa/target/" data-test-link="rewrite-spa-target">
        the target route
      </Link>
      <Link href="/rewrite-spa-other-app/" data-test-link="rewrite-spa-other">
        a URL another app serves
      </Link>
      <Link href="/qwikrouter-test/rewrite-spa/dynamic/one/" data-test-link="rewrite-spa-dynamic">
        a dynamic route
      </Link>
      <Link href="/qwikrouter-test/rewrite-spa/declared/" data-test-link="rewrite-spa-declared">
        declared rewrite to the target
      </Link>
      <Link
        href="/qwikrouter-test/rewrite-spa/declared-elsewhere/"
        data-test-link="rewrite-spa-declared-elsewhere"
      >
        declared, but the middleware sends it elsewhere
      </Link>
    </>
  );
});
