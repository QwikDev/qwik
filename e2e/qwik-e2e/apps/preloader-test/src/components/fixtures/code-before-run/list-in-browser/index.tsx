import { component$, useComputed$, useSignal } from '@qwik.dev/core';
import { ShowButton } from '../show-button';
import { Row } from './row';

export default component$(() => {
  const n = useSignal(1);
  const total = useComputed$(() => n.value * 3, { serializationStrategy: 'never' });
  const shown = useSignal(false);
  return (
    <section class="fixture" data-fixture="code-before-run/list-in-browser">
      <h2>a list rendered in the browser holds a restored computed</h2>
      <ShowButton shown={shown} />
      {shown.value && [1, 2, 3].map((id) => <Row key={id} id={id} total={total} />)}
    </section>
  );
});
