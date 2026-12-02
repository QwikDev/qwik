import { component$, Catch, useComputed$, useSignal } from '@qwik.dev/core';
import { CatchFallback, errMsg } from '../../components/catch/catch';

const EmbeddedFragment = component$(() => {
  const fragmentHtml = useComputed$(async () => {
    const url = `http://localhost:${(globalThis as any).PORT}/error-handling-fragment/`;
    const res = await fetch(url);
    return res.text();
  });
  return <div id="catch-embed" dangerouslySetInnerHTML={fragmentHtml.value} />;
});

export default component$(() => {
  const touched = useSignal(0);
  return (
    <>
      <Catch fallback$={(e) => <CatchFallback id="catch-host-fb" msg={errMsg(e)} />}>
        <section id="catch-host-content">
          <p>host content</p>
          <button id="catch-host-button" onClick$={() => touched.value++}>
            Touch host
          </button>
          <span id="catch-host-count">{touched.value}</span>
        </section>
      </Catch>
      <EmbeddedFragment />
    </>
  );
});
