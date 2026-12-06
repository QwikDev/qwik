import type { RequestHandler } from '@qwik.dev/router';

export const onRequest: RequestHandler = ({ url, rewrite }) => {
  if (url.pathname === '/navigation/pretty/') {
    throw rewrite('/navigation/to-small/');
  }
};
