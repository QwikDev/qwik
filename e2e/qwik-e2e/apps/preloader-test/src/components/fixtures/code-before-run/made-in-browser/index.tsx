import { component$, useSignal, useStore, type ReadonlySignal } from '@qwik.dev/core';
import { Late } from './late';
import { Reader } from './reader';

export default component$(() => {
  const registry = useStore<{ total: ReadonlySignal<number> | null }>({ total: null });
  const shown = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/made-in-browser">
      <h2>a component rendered in the browser puts its computed in a store the server wrote</h2>
      <button data-testid="show" onClick$={() => (shown.value = true)}>
        Show
      </button>
      {shown.value && <Late registry={registry} />}
      <Reader registry={registry} />
    </section>
  );
});
