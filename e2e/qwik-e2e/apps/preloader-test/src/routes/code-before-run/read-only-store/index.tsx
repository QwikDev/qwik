import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ReadOnlyStore from '~/components/fixtures/code-before-run/read-only-store';

export default component$(() => <ReadOnlyStore />);

export const head: DocumentHead = { title: 'code before run: read-only-store' };
