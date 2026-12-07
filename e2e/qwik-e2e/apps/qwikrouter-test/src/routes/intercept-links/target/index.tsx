import { component$ } from '@qwik.dev/core';

export default component$(() => {
  return (
    <div>
      <h1 id="intercept-links-target">Target</h1>
      <a id="target-self" href="./">
        This page
      </a>
      <a id="back" href="../">
        Back
      </a>
    </div>
  );
});
