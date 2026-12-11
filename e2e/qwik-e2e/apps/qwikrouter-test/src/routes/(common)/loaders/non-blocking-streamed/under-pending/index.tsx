import { component$, Pending } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useSlow = routeLoader$(
  async () => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return 'streamed value';
  },
  { blockSSR: false }
);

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
