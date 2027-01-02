import { component$, useComputed$, useSignal, type ReadonlySignal } from '@qwik.dev/core';
import { Pusher } from './pusher';
import { Reader } from './reader';

export default component$(() => {
  const n = useSignal(1);
  const total = useComputed$(() => n.value * 10, { serializationStrategy: 'never' });
  const list = useSignal<{ total: ReadonlySignal<number> }[]>([]);
  return (
    <section class="fixture" data-fixture="code-before-run/unseen-push">
      <h2>a handler pushes a computed into a plain array, another reads it</h2>
      <Pusher list={list} total={total} />
      <Reader list={list} />
    </section>
  );
});
