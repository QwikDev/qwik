import { component$, type Signal, useSignal, useVisibleTask$ } from '@qwik.dev/core';

declare global {
  interface Window {
    asyncSiblingFallbacks: {
      firstPending: boolean;
      completeFirst: () => void;
      completeSecond: () => void;
      first: Promise<void>;
      second: Promise<void>;
    };
  }
}

const Placeholder = component$<{ id: string; ready: Signal<boolean> }>(({ id, ready }) => {
  useVisibleTask$(async () => {
    if (id === 'second') {
      await window.asyncSiblingFallbacks.second;
    }
    ready.value = true;
  });
  return <p id={`${id}-placeholder`}>{id} is preparing</p>;
});

const Details = component$(async () => {
  window.asyncSiblingFallbacks.firstPending = true;
  await window.asyncSiblingFallbacks.first;
  return <i id="first-details">first details</i>;
});

const Panel = component$<{ id: 'first' | 'second' }>(({ id }) => {
  const ready = useSignal(false);
  if (!ready.value) {
    return <Placeholder id={id} ready={ready} />;
  }

  return (
    <>
      {Promise.resolve(
        <>
          {id === 'first' && <Details />}
          <button id={id}>{id}</button>
        </>
      )}
    </>
  );
});

export const AsyncSiblingFallbacks = component$(() => (
  <div id="async-sibling-fallbacks">
    <Panel id="first" />
    <Panel id="second" />
  </div>
));
