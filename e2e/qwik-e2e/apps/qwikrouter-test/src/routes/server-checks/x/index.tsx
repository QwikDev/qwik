import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

// With /y/ this is a redirect loop.
export const onGet: RequestHandler = ({ redirect }) => {
  throw redirect(302, '/qwikrouter-test/server-checks/y/');
};

export default component$(() => <h1 id="server-checks-x">X</h1>);
