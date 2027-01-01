import { component$ } from '@qwik.dev/core';
import { Form, useNavigate, type RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ cookie, redirect, url }) => {
  if (url.searchParams.get('q') === 'lamp' || cookie.has('server-checks-only-lamp')) {
    throw redirect(302, '/qwikrouter-test/server-checks/product/');
  }
};

export default component$(() => {
  const nav = useNavigate();
  return (
    <>
      <h1 id="server-checks-search">Search</h1>
      <Form>
        <input name="q" aria-label="Product" />
        <button type="submit">Search</button>
      </Form>
      <button onClick$={() => nav()}>Refresh</button>
    </>
  );
});
