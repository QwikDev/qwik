import { component$, isBrowser, Pending, useContext, useTask$ } from '@qwik.dev/core';
import { useDocumentHead, useLocation, type DocumentHead } from '@qwik.dev/router';
import { Shared, usePage, useStreamedPage } from '../layout';

const Streamed = component$(() => <p id="next-streamed">{useStreamedPage().value}</p>);

export default component$(() => {
  const page = usePage();
  const location = useLocation();
  const documentHead = useDocumentHead();
  const { doubled, title } = useContext(Shared);
  useTask$(() => {
    if (isBrowser) {
      return (window as any).__holdRender?.(page, {
        path: page.value,
        url: location.url.pathname,
        title: title.value,
        headTitle: documentHead.title,
        doubled: doubled.value,
      });
    }
  });
  return (
    <>
      <p id="next-page">
        {page.value} double {doubled.value}
      </p>
      <Pending fallback$={() => <p id="next-loading">Loading</p>} delay={0}>
        <Streamed />
      </Pending>
    </>
  );
});

export const head: DocumentHead = ({ resolveValue }) => ({ title: resolveValue(usePage) });
