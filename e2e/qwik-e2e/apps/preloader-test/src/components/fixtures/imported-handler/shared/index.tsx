import { $, component$ } from '@qwik.dev/core';
import { showDone, title } from './show-done';

export default component$(() => (
  <section class="fixture" data-fixture="imported-handler/shared">
    <h2>{title}</h2>
    <button data-testid="trigger" onClick$={$(showDone)}>
      Run
    </button>
    <output data-testid="result" />
  </section>
));
