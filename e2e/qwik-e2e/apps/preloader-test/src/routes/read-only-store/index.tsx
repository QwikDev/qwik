import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ReadOnlyStore from '~/components/fixtures/read-only-store';

export default component$(() => <ReadOnlyStore />);

export const head: DocumentHead = { title: 'read-only store' };
