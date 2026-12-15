import { countRun } from '../runs';
import { component$, useSignal } from '@qwik.dev/core';
import { Worker } from './worker';

export default component$(() => {
  const loading = useSignal(false);
  const request = useSignal(0);
  return (
    <section class="fixture" data-fixture="code-before-run/spinner">
      <h2>a click that shows a spinner</h2>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          loading.value = true;
          request.value++;
        }}
      >
        Start
      </button>
      <span data-testid="spinner">{loading.value ? 'loading' : 'idle'}</span>
      <Worker request={request} loading={loading} />
    </section>
  );
});
