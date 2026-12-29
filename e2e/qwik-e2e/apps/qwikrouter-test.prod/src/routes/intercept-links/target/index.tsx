import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useTarget = routeLoader$(() => 'loaded');

export default component$(() => {
  return <h1 id="intercept-links-target">Target {useTarget().value}</h1>;
});
