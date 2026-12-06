import { component$, useSignal, useStore } from '@qwik.dev/core';

export default component$(() => {
  const store = useStore({ name: 'one store', count: 1 });
  const shown = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/one-store">
      <h2>a handler capturing one store</h2>
      <button data-testid="trigger" onClick$={() => (shown.value = `${store.name} ${store.count}`)}>
        Read
      </button>
      <output data-testid="result" data-done={shown.value ? '' : undefined}>
        {shown.value}
      </output>
    </section>
  );
});
