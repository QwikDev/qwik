import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import TypingWithABigStore from '~/components/fixtures/code-before-run/typing-big-store';

export default component$(() => <TypingWithABigStore />);

export const head: DocumentHead = {
  title: 'typing with a big store',
};
