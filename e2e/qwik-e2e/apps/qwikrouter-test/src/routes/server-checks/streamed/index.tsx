import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useStreamed = routeLoader$(() => 'Streamed value', {
  id: 'server-checks-streamed',
  blockSSR: false,
  // Skip prefetch so the request marks the first render read.
  cacheControl: 'immutable',
});

export default component$(() => <p id="server-checks-streamed">{useStreamed().value}</p>);
