import type { RequestHandler } from '@qwik.dev/router';

const base = '/qwikrouter-test.prod/rewrite-prefetch/';

export const onRequest: RequestHandler = ({ url, rewrite }) => {
  if (url.pathname.startsWith(`${base}pretty`)) {
    throw rewrite(`${base}target/`);
  }
};
