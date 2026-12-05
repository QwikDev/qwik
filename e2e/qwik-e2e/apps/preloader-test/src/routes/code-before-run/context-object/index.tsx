import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ContextObject from '~/components/fixtures/code-before-run/context-object';

export default component$(() => <ContextObject />);

export const head: DocumentHead = { title: 'code before run: context-object' };
