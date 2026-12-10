import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useBlockingRedirect = routeLoader$(
  async ({ redirect }) => {
    throw redirect(302, '/qwikrouter-test/loaders/non-blocking/');
  },
  { blocking: true }
);

export default component$(() => {
  useBlockingRedirect();
  return <div id="blocking-redirect-rendered">rendered</div>;
});
