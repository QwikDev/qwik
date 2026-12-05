import { $, component$, useSignal, useTask$ } from '@qwik.dev/core';

export default component$(() => {
  const step = useSignal(0);
  const shown = useSignal('');
  useTask$(async ({ track }) => {
    if (!track(step)) {
      return;
    }
    const next$ = $(() => 'next ran');
    shown.value = await next$();
  });
  return (
    <section class="fixture" data-fixture="code-before-run/made-by-task">
      <h2>a QRL made by a task the click sets off</h2>
      <button data-testid="trigger" onClick$={() => step.value++}>
        Step
      </button>
      <output data-testid="result" data-done={shown.value ? '' : undefined}>
        {shown.value}
      </output>
    </section>
  );
});
