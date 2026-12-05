import { component$, useSignal } from '@qwik.dev/core';
import { actions } from './actions';

export default component$(() => {
  const name = useSignal<'a' | 'b'>('b');
  const shown = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/picked-by-name">
      <h2>a handler calling a QRL picked by name</h2>
      <button
        data-testid="trigger"
        onClick$={async () => (shown.value = await actions[name.value]())}
      >
        Pick
      </button>
      <output data-testid="result" data-done={shown.value ? '' : undefined}>
        {shown.value}
      </output>
    </section>
  );
});
