import { $, component$ } from '@qwik.dev/core';
import { showDone } from './show-done';

export default component$(() => (
  <section class="fixture" data-fixture="imported-handler/only">
    <h2>Handler imported from another module</h2>
    <button data-testid="trigger" onClick$={$(showDone)}>
      Run
    </button>
    <output data-testid="result" />
  </section>
));
