import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ListInBrowser from '~/components/fixtures/code-before-run/list-in-browser';

export default component$(() => <ListInBrowser />);

export const head: DocumentHead = { title: 'code before run: list-in-browser' };
