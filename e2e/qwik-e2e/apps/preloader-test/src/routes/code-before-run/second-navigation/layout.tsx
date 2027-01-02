import { component$, Slot } from '@qwik.dev/core';
import SecondNavigation from '~/components/fixtures/code-before-run/second-navigation';

export default component$(() => (
  <>
    <SecondNavigation />
    <Slot />
  </>
));
