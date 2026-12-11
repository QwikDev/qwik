import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import UnseenPush from '~/components/fixtures/code-before-run/unseen-push';

export default component$(() => <UnseenPush />);

export const head: DocumentHead = { title: 'code before run: unseen-push' };
