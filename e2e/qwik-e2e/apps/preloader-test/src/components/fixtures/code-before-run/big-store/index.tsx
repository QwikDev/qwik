import { component$, useSignal } from '@qwik.dev/core';
import { ShowButton } from '../show-button';
import { Rows } from './rows';

export default component$(() => {
  const shown = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/big-store">
      <h2>a component rendered in the browser holding 10,000 rows in a signal</h2>
      <ShowButton shown={shown} />
      {shown.value && <Rows />}
    </section>
  );
});
