import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ContextInBrowser from '~/components/fixtures/code-before-run/context-in-browser';

export default component$(() => <ContextInBrowser />);

export const head: DocumentHead = { title: 'code before run: context-in-browser' };
