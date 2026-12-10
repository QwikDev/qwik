import { component$, isBrowser, Slot, useTask$ } from '@qwik.dev/core';
import { useLocation } from '@qwik.dev/router';

export default component$(() => {
  const loc = useLocation();
  // Records every route the client reacts to, for the tests to read.
  useTask$(({ track }) => {
    const pathname = track(() => loc.url.pathname);
    if (isBrowser) {
      ((window as any).__seenPathnames ||= []).push(pathname);
    }
  });
  return (
    <>
      <output id="server-checks-navigating">{loc.isNavigating ? 'navigating' : 'idle'}</output>
      {loc.error && <p id="server-checks-error">Could not open the page</p>}
      <Slot />
    </>
  );
});
