import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ redirect }) => {
  throw redirect(302, '/router-recipe/products/');
};

// Without a component, this module would also answer the layout's loader requests.
export default component$(() => null);
