import { component$, isBrowser, useTask$ } from '@qwik.dev/core';
import { useStreamedPage } from '../layout';

export default component$(() => {
  const streamed = useStreamedPage();
  useTask$(() => {
    if (isBrowser) {
      const w = window as any;
      (w.__pending ||= []).push(streamed.pending);
      w.__streamed = streamed.value;
    }
  });
  return <p id="streamed-page">{streamed.value}</p>;
});
