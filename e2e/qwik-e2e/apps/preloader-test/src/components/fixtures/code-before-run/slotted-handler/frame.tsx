import { component$, Slot } from '@qwik.dev/core';

export const Frame = component$(() => (
  <div class="frame">
    <Slot />
  </div>
));
