import { countRun } from '../runs';
import { component$, useSignal } from '@qwik.dev/core';
import { Panel } from './panel';

export default component$(() => {
  const label = useSignal('closed');
  const open = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/label-and-panel">
      <h2>a click that updates a label and shows a panel</h2>
      <button
        data-testid="trigger"
        onClick$={() => {
          countRun();
          label.value = 'open';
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
