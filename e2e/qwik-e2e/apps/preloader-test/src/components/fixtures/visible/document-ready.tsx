import { component$, useSignal, useVisibleTask$ } from '@qwik.dev/core';

export default component$(() => {
  const input = useSignal(1);
  const a = useSignal(0);
  const b = useSignal(0);
  const out = useSignal(0);

  useVisibleTask$(
    () => {
      const n = input.value;
      a.value = n && n + 1;
    },
    { strategy: 'document-ready' }
  );
  useVisibleTask$(
    () => {
      const n = a.value;
      b.value = n && n + 1;
    },
    { strategy: 'document-ready' }
  );
  useVisibleTask$(
    () => {
      const n = b.value;
      out.value = n && n + 1;
    },
    { strategy: 'document-ready' }
  );

  return (
    <section class="fixture" data-fixture="visible/document-ready">
      <h2>visible task, document-ready, below the fold</h2>
      <output data-testid="result" data-done={out.value ? '' : undefined}>
        {out.value}
      </output>
    </section>
  );
});
