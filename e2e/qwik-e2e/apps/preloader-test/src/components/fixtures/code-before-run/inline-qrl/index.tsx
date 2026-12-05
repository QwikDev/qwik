import { $, component$, useSignal } from '@qwik.dev/core';

export default component$(() => {
  const saved = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/inline-qrl">
      <h2>a handler calling an inline QRL</h2>
      <button
        data-testid="trigger"
        onClick$={async () => {
          const save$ = $(() => {
            saved.value = 'saved';
          });
          await save$();
        }}
      >
        Save
      </button>
      <output data-testid="result" data-done={saved.value ? '' : undefined}>
        {saved.value}
      </output>
    </section>
  );
});
