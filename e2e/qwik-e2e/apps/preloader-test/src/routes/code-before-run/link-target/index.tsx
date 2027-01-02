import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import LinkTarget from '~/components/fixtures/code-before-run/link-target';

export default component$(() => <LinkTarget />);

export const head: DocumentHead = { title: 'code before run: link-target' };
