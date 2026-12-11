import { component$, useComputed$, useContextProvider, useSignal } from '@qwik.dev/core';
import { ShowButton } from '../show-button';
import { Child } from './child';
import { ContextInBrowser } from './context';

export default component$(() => {
  const n = useSignal(1);
  const shown = useSignal(false);
  useContextProvider(ContextInBrowser, {
    total: useComputed$(() => n.value * 3, { serializationStrategy: 'never' }),
  });
  return (
    <section class="fixture" data-fixture="code-before-run/context-in-browser">
      <h2>a child rendered in the browser reads a restored computed from its context</h2>
      <ShowButton shown={shown} />
      {shown.value && <Child />}
    </section>
  );
});
