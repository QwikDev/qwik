import { component$ } from '@qwik.dev/core';
import { Form, Link, routeAction$, routeLoader$, useNavigate } from '@qwik.dev/router';

export const useTarget = routeLoader$(({ originalUrl, url }) => ({
  original: originalUrl.pathname,
  served: url.pathname,
}));

export const useSubmit = routeAction$(() => ({ done: true }));

export default component$(() => {
  const target = useTarget();
  const submit = useSubmit();
  const nav = useNavigate();
  return (
    <>
      <h1 id="rewrite-spa-target">rewrite spa: target</h1>
      <p id="rewrite-spa-original">{target.value.original}</p>
      <p id="rewrite-spa-served">{target.value.served}</p>
      <Form action={submit}>
        <button type="submit" id="rewrite-spa-submit">
          submit
        </button>
      </Form>
      {submit.value?.done && <p id="rewrite-spa-action-done">action done</p>}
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
      <button
        id="rewrite-spa-force-new-hash"
        onClick$={() => nav(`${target.value.original}#new`, { forceReload: true })}
      >
        same page, new hash, forced
      </button>
      <Link href="/qwikrouter-test/rewrite-spa/" id="rewrite-spa-back">
        back
      </Link>
    </>
  );
});
