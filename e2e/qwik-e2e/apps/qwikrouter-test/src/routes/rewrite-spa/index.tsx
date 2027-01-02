import { component$ } from '@qwik.dev/core';
import { Link, useLocation } from '@qwik.dev/router';

export default component$(() => {
  const location = useLocation();
  return (
    <>
      <h1 id="rewrite-spa-source" data-pending-path={location.nextUrl?.pathname ?? ''}>
        rewrite spa: source
      </h1>
      <Link href="/qwikrouter-test/rewrite-spa/pretty/" data-test-link="rewrite-spa-pretty">
        pretty URL, no route of its own, rewritten to a different route
      </Link>
      <Link
        href="/qwikrouter-test/rewrite-spa/pretty-cached/"
        data-test-link="rewrite-spa-pretty-cached"
      >
        second pretty URL, same target
      </Link>
      <Link href="/qwikrouter-test/endpoint-runs/" data-test-link="rewrite-spa-endpoint">
        an endpoint, loaded by the browser
      </Link>
      <Link href="/qwikrouter-test/endpoint-rewrite/" data-test-link="rewrite-spa-endpoint-rewrite">
        an endpoint whose middleware rewrites to a page
      </Link>
    </>
  );
});
