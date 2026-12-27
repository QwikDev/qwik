import { component$ } from '@qwik.dev/core';
import { Form, Link, routeAction$, routeLoader$, useLocation } from '@qwik.dev/router';

export const useTarget = routeLoader$(({ originalUrl, url }) => ({
  original: originalUrl.pathname,
  served: url.pathname,
}), { blocking: true });

export const useSubmit = routeAction$(() => ({ done: true }));

export default component$(() => {
  const target = useTarget();
  const submit = useSubmit();
  const location = useLocation();
  return (
    <>
      <h1 id="rewrite-spa-target">rewrite spa: target</h1>
      <p id="rewrite-spa-original">{target.value.original}</p>
      <p id="rewrite-spa-served">{target.value.served}</p>
      <Form action={submit}>
        <button type="submit" id="rewrite-spa-submit" disabled={location.isNavigating}>
          submit
        </button>
      </Form>
      {submit.value?.done && !location.isNavigating && (
        <p id="rewrite-spa-action-done">action done</p>
      )}
      <button
        id="rewrite-spa-submit-js"
        onClick$={() => {
          (window as any).__submitOutcome = 'pending';
          submit.submit().then(
            () => ((window as any).__submitOutcome = 'resolved'),
            () => ((window as any).__submitOutcome = 'rejected')
          );
        }}
      >
        submit from code
      </button>
      <Link href="/qwikrouter-test/rewrite-spa/" id="rewrite-spa-back">
        back
      </Link>
    </>
  );
});
