import { component$ } from '@qwik.dev/core';
import { Link, routeLoader$ } from '@qwik.dev/router';

export const useTarget = routeLoader$(({ originalUrl }) => originalUrl.pathname);

export default component$(() => {
  const original = useTarget();
  return (
    <>
      <h1 id="rewrite-prefetch-target">rewrite prefetch: target</h1>
      <p id="rewrite-prefetch-original">{original.value}</p>
      <Link id="rp-plain" href="/qwikrouter-test.prod/rewrite-prefetch/plain/">
        plain page
      </Link>
    </>
  );
});
