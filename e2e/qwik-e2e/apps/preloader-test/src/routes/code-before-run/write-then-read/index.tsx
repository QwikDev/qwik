import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import WriteThenRead from '~/components/fixtures/code-before-run/write-then-read';

export default component$(() => <WriteThenRead />);

export const head: DocumentHead = { title: 'code before run: write-then-read' };
