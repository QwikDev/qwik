import { component$, useComputed$, useContext, useSignal } from '@qwik.dev/core';
import { Link, useDocumentHead, useLocation, usePreventNavigate$ } from '@qwik.dev/router';
import { Shared, usePage, useStreamedPage } from './layout';

export default component$(() => {
  const { count, doubled, title } = useContext(Shared);
  const location = useLocation();
  const documentHead = useDocumentHead();
  const page = usePage();
  const streamed = useStreamedPage();
  const section = useComputed$(() => page.value.split('/').at(-2));
  const clicks = useSignal(0);
  const blocked = useSignal(0);
  usePreventNavigate$((url) => {
    if (url instanceof URL && url.pathname.endsWith('/login/')) {
      blocked.value++;
      return true;
    }
    return false;
  });
  return (
    <main>
      <Link href="/qwikrouter-test/server-checks/render/next/" prefetch={false}>
        Next page
      </Link>
      <Link href="/qwikrouter-test/server-checks/render/streamed/" prefetch={false}>
        Streamed page
      </Link>
      <Link href="/qwikrouter-test/server-checks/item/1/" prefetch={false}>
        Item 1
      </Link>
      <Link href="/qwikrouter-test/server-checks/login/" prefetch={false}>
        Login
      </Link>
      <Link href="/qwikrouter-test/server-checks/render/" prefetch={false}>
        This page
      </Link>
      <output id="blocked">Blocked {blocked.value}</output>
      <button onClick$={() => clicks.value++}>Clicks {clicks.value}</button>
      <button onClick$={() => count.value++}>Double {doubled.value}</button>
      <button
        onClick$={() =>
          (window as any).__readPage?.(page, {
            path: page.value,
            url: location.url.pathname,
            title: title.value,
            headTitle: documentHead.title,
          })
        }
      >
        Read page
      </button>
      <output id="current-page">{page.value}</output>
      <output id="current-section">{section.value}</output>
      <output id="current-streamed">{streamed.value}</output>
    </main>
  );
});
