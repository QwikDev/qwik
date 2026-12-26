import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useTarget = routeLoader$(() => 'loaded');

export default component$(() => {
  return (
    <div>
      <h1 id="intercept-links-target">Target {useTarget().value}</h1>
      <a id="target-self" href="./">
        This page
      </a>
      <a id="back" href="../">
        Back
      </a>
    </div>
  );
});
