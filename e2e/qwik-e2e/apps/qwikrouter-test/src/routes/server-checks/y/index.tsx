import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ redirect }) => {
  throw redirect(302, '/qwikrouter-test/server-checks/x/');
};

export default component$(() => <h1 id="server-checks-y">Y</h1>);
