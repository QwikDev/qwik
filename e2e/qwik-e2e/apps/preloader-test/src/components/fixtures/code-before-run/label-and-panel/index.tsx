import { countRun } from '../runs';
import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { Panel } from './panel';

export default component$(() => {
  const count = useSignal(0);
  const double = useComputed$(() => count.value * 2, { serializationStrategy: 'never' });
  const label = useSignal('closed');
  const open = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/label-and-panel">
      <h2>a click that updates a label and shows a panel</h2>
      <button
        data-testid="trigger"
        onClick$={() => {
          (globalThis as { handlerStartedAt?: number }).handlerStartedAt = performance.now();
          countRun();
          count.value++;
          label.value = `${double.value}`;
          open.value = true;
        }}
      >
        Open
      </button>
      <span data-testid="label">{label.value}</span>
      {open.value && <Panel />}
    </section>
  );
});
