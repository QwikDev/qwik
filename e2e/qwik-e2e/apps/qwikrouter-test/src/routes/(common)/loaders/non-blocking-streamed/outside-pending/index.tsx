import { component$ } from '@qwik.dev/core';
import { useSlow } from '../data';

export { useSlow };

export default component$(() => {
  const slow = useSlow();
  return (
    <div>
      <p id="streamed-before">text before the loader</p>
      {/* The stream sends its first chunk only once it holds 20 KB. */}
      <p>{'.'.repeat(20_000)}</p>
      <p id="streamed-value">{slow.value}</p>
      <p id="streamed-after">text after the loader</p>
    </div>
  );
});
