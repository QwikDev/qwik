import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import InlineQrl from '~/components/fixtures/code-before-run/inline-qrl';

export default component$(() => <InlineQrl />);

export const head: DocumentHead = { title: 'code before run: inline-qrl' };
