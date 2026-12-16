import { component$, Slot } from '@qwik.dev/core';
import { Form, routeAction$ } from '@qwik.dev/router';
import { ByUrlLinks } from '~/components/fixtures/navigation/by-url-links';
import { UrlBanner } from '~/components/fixtures/navigation/url-banner';

export const useSave = routeAction$((_, { url }) => ({ path: url.pathname }));

export default component$(() => {
  const save = useSave();
  return (
    <>
      <ByUrlLinks />
      <UrlBanner />
      <Form action={save}>
        <button type="submit">Save this page</button>
        <output data-testid="saved-path">{save.value?.path}</output>
      </Form>
      <Slot />
    </>
  );
});
