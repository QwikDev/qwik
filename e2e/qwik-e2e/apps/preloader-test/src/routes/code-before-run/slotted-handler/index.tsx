import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import SlottedHandler from '~/components/fixtures/code-before-run/slotted-handler';

export default component$(() => <SlottedHandler />);

export const head: DocumentHead = { title: 'code before run: slotted-handler' };
