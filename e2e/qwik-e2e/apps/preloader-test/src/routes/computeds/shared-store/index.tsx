import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import RowTasksSharingAStore from '~/components/fixtures/computeds/shared-store';

export default component$(() => <RowTasksSharingAStore />);

export const head: DocumentHead = {
  title: 'row tasks sharing a store',
};
