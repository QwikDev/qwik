import { component$, useSignal } from '@qwik.dev/core';
import { Opener } from './opener';
import { Panel } from './panel';
import { Shelf } from './shelf';

export default component$(() => {
  const open = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/after-rerender">
      <h2>a click after a component re-rendered</h2>
      <Shelf open={open} />
      <Opener open={open} />
      <Panel open={open} />
    </section>
  );
});
