import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import MadeByTask from '~/components/fixtures/code-before-run/made-by-task';

export default component$(() => <MadeByTask />);

export const head: DocumentHead = { title: 'code before run: made-by-task' };
