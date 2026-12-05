import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import MadeInBrowser from '~/components/fixtures/code-before-run/made-in-browser';

export default component$(() => <MadeInBrowser />);

export const head: DocumentHead = { title: 'code before run: made-in-browser' };
