import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import AfterRerender from '~/components/fixtures/code-before-run/after-rerender';

export default component$(() => <AfterRerender />);

export const head: DocumentHead = { title: 'a click after a component re-rendered' };
