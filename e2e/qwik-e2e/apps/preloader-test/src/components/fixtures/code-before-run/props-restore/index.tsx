import { component$, useComputed$, useSignal, useStore } from '@qwik.dev/core';
import { Child } from './child';

export default component$(() => {
  const count = useSignal(1);
  const total = useComputed$(() => count.value + 5);
  const store = useStore({ deep: { total } });
  return (
    <section class="fixture" data-fixture="code-before-run/props-restore">
      <h2>a handler reading a computed deep in its props</h2>
      <Child store={store} count={count} />
    </section>
  );
});
