import { component$, useComputed$, useSignal, type ReadonlySignal } from '@qwik.dev/core';
import { ShowButton } from '../show-button';
import { Putter } from './putter';
import { Reader } from './reader';

export default component$(() => {
  const n = useSignal(1);
  const total = useComputed$(() => n.value * 3, { serializationStrategy: 'never' });
  const slot = useSignal<ReadonlySignal<number> | null>(null);
  const shown = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/signal-in-browser">
      <h2>a browser render puts a restored computed in a signal</h2>
      <ShowButton shown={shown} />
      {shown.value && <Putter total={total} slot={slot} />}
      <Reader slot={slot} />
    </section>
  );
});
