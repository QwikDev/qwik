import { component$, sync$, useOnDocument, useSignal } from '@qwik.dev/core';

const BlockHashLink = component$(() => {
  useOnDocument(
    'click',
    sync$((event: Event) => {
      if ((event.target as Element).closest('#blocked-hash')) {
        event.preventDefault();
      }
    })
  );
  return <p id="blocking">Blocking</p>;
});

export default component$(() => {
  const block = useSignal(false);
  return (
    <div>
      <h1>Document Handler</h1>
      <button id="block" onClick$={() => (block.value = true)}>
        Block
      </button>
      {block.value && <BlockHashLink />}
      <a id="blocked-hash" href="#target">
        To Target
      </a>
      <div id="target">Target</div>
    </div>
  );
});
