import { component$, useComputed$, useContextProvider, useSignal } from '@qwik.dev/core';
import { ShowButton } from '../show-button';
import { Child } from './child';
import { MountedTaskContext } from './context';

export default component$(() => {
  const n = useSignal(3);
  const shown = useSignal(false);
  useContextProvider(MountedTaskContext, {
    total: useComputed$(() => n.value * 3, { serializationStrategy: 'never' }),
  });
  return (
    <section class="fixture" data-fixture="code-before-run/mounted-task">
      <h2>a task in a component the click mounts reads a context computed</h2>
      <ShowButton shown={shown} testid="trigger" />
      {shown.value && <Child />}
    </section>
  );
});
