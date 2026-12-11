import { component$, useSignal } from '@qwik.dev/core';
import { ShowButton } from '../show-button';
import { Child } from './child';

export default component$(() => {
  const n = useSignal(4);
  const shown = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/wrapped-in-browser">
      <h2>a browser render makes a computed outside a hook and wraps it</h2>
      <ShowButton shown={shown} />
      {shown.value && <Child n={n} />}
    </section>
  );
});
