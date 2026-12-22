import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

const base = '/qwikrouter-test.prod/rewrite-prefetch/';

export default component$(() => {
  return (
    <>
      <h1 id="rewrite-prefetch-source">rewrite prefetch: source</h1>
      <Link id="rp-visible" href={`${base}pretty/`}>
        rewritten URL, default prefetch
      </Link>
      <Link id="rp-intent" href={`${base}pretty-intent/`} prefetchBundles="intent">
        rewritten URL, bundles on intent
      </Link>
      <Link
        id="rp-commit"
        href={`${base}pretty-commit/`}
        prefetchBundles="commit"
        prefetchData="commit"
      >
        rewritten URL, prefetch on commit
      </Link>
      <Link id="rp-off" href={`${base}pretty-off/`} prefetchBundles="off" prefetchData="off">
        rewritten URL, no prefetch
      </Link>
      <Link id="rp-dead" href={`${base}dead/`}>
        no route and no rewrite
      </Link>
      <Link id="rp-static" href={`${base}target/`}>
        static route
      </Link>
      <Link id="rp-dynamic" href={`${base}item/42/`}>
        dynamic route
      </Link>
    </>
  );
});
