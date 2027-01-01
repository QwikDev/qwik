import { component$, Pending } from '@qwik.dev/core';
import { useSlow } from '../data';

export { useSlow };

const Slow = component$(() => {
  const slow = useSlow();
  return <p id="streamed-value">{slow.value}</p>;
});

export default component$(() => (
  <div>
    <Pending fallback$={() => <p id="streamed-fallback">streamed fallback</p>} delay={0}>
      <Slow />
    </Pending>
    <p id="streamed-after">text after the loader</p>
  </div>
));
