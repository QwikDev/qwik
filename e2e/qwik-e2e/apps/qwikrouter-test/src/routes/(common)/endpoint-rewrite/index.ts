import type { RequestHandler } from '@qwik.dev/router';

// An endpoint whose own middleware rewrites to a page.
export const onRequest: RequestHandler = ({ rewrite }) => {
  throw rewrite('/qwikrouter-test/rewrite-spa/target/');
};

export const onGet: RequestHandler = (ev) => {
  ev.json(200, { reached: 'onGet' });
};
