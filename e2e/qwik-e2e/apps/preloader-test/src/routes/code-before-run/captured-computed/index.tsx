import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import CapturedComputed from '~/components/fixtures/code-before-run/captured-computed';

export default component$(() => <CapturedComputed />);

export const head: DocumentHead = {
  title: 'code before run: captured-computed',
};
