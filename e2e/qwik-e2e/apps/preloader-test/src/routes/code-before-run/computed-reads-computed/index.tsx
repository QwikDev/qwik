import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ComputedReadsComputed from '~/components/fixtures/code-before-run/computed-reads-computed';

export default component$(() => <ComputedReadsComputed />);

export const head: DocumentHead = { title: 'code before run: computed-reads-computed' };
