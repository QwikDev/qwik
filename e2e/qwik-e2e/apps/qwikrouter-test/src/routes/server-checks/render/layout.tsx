import {
  component$,
  createContextId,
  Slot,
  useComputed$,
  useContextProvider,
  useSignal,
  type Signal,
} from '@qwik.dev/core';
import { routeLoader$, useLocation } from '@qwik.dev/router';

export const usePage = routeLoader$(({ url }) => url.pathname, {
  id: 'server-checks-render',
  search: [],
});

export const useStreamedPage = routeLoader$(({ url }) => url.pathname, {
  id: 'server-checks-render-streamed',
  blockSSR: false,
  search: [],
});

export const Shared = createContextId<{
  count: Signal<number>;
  doubled: Readonly<Signal<number>>;
  title: Readonly<Signal<string>>;
}>('server-checks-render');

export default component$(() => {
  const location = useLocation();
  const page = usePage();
  const count = useSignal(0);
  const doubled = useComputed$(() => count.value * 2);
  const title = useComputed$(() => page.value.toUpperCase());
  useContextProvider(Shared, { count, doubled, title });
  return (
    <>
      <output id="active-path">{location.url.pathname}</output>
      <Slot />
    </>
  );
});
