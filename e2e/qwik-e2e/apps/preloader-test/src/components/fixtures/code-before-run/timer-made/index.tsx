import {
  component$,
  createComputed$,
  useSignal,
  useStore,
  type ReadonlySignal,
} from '@qwik.dev/core';
import { isServer } from '@qwik.dev/core/build';
import { Reader } from '../made-in-browser/reader';
import { Start } from './start';

export default component$(() => {
  const registry = useStore<{ total: ReadonlySignal<number> | null }>({ total: null });
  const n = useSignal(4);
  const started = useSignal(false);
  if (started.value && !isServer) {
    setTimeout(() => {
      registry.total = createComputed$(() => n.value * 5);
      (globalThis as { timerPublished?: boolean }).timerPublished = true;
    });
  }
  return (
    <section class="fixture" data-fixture="code-before-run/timer-made">
      <h2>a timer a render started puts a computed it made in a store the server wrote</h2>
      <Start started={started} />
      <Reader registry={registry} />
    </section>
  );
});
