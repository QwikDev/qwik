import { component$, isBrowser, useComputed$, useTask$, type ComputedSignal } from '@qwik.dev/core';
import { Link, routeLoader$, useLocation, type DocumentHead } from '@qwik.dev/router';
import { useSharedData } from '../layout';

export const useChildData = routeLoader$(
  ({ params, redirect }) => {
    if (params.id === 'redirect') {
      throw redirect(302, '/qwikrouter-test/loader-navigation/child/');
    }
    return { hello: `child ${params.id}`, token: crypto.randomUUID() };
  },
  {
    id: 'navigation-dynamic-child',
    blocking: true,
  }
);

export default component$(() => {
  const shared = useSharedData();
  const child = useChildData();
  const location = useLocation();
  const token = useComputed$(() => shared.value.token);
  useTask$(() => {
    const probe = isBrowser && (window as any).__loaderProbe;
    if (probe) {
      probe.firstChildRead ??= {
        routePath: location.url.pathname,
        pathname: shared.value.pathname,
        token: token.value,
      };
    }
  });
  return (
    <>
      <output id="dynamic-loader-token">{child.value.token}</output>
      <p id="dynamic-loader-value">{child.value.hello}</p>
      <button
        id="refresh-shared-from-child"
        onClick$={() => (shared as ComputedSignal<unknown>).invalidate(true)}
      >
        {token.value}
      </button>
      <Link id="loader-parent" href="/qwikrouter-test/loader-navigation/" prefetch={false}>
        Parent
      </Link>
    </>
  );
});

export const head: DocumentHead = ({ resolveValue }) => ({
  title: resolveValue(useChildData).hello,
});
