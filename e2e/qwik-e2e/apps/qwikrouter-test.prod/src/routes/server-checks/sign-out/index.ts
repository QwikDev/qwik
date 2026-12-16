import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ cookie, redirect }) => {
  cookie.delete('server-checks-role', { path: '/' });
  throw redirect(302, '/qwikrouter-test.prod/server-checks/');
};
