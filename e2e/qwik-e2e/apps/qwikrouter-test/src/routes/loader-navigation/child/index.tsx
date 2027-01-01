import { component$ } from '@qwik.dev/core';
import { Link, routeLoader$, usePreventNavigate$, type DocumentHead } from '@qwik.dev/router';

export const useChildData = routeLoader$(() => ({ hello: 'static child' }), {
  id: 'navigation-static-child',
  blocking: true,
});

export default component$(() => {
  usePreventNavigate$((url) => (window as any).__loaderProbe?.guard?.('child', url) ?? false);
  return (
    <nav>
      <Link id="loader-parent" href="/qwikrouter-test/loader-navigation/" prefetch={false}>
        Parent
      </Link>
    </nav>
  );
});

export const head: DocumentHead = ({ resolveValue }) => ({
  title: resolveValue(useChildData).hello,
});
