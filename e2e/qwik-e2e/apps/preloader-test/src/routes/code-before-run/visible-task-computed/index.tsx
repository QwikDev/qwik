import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import VisibleTaskComputed from '~/components/fixtures/code-before-run/visible-task-computed';

export default component$(() => <VisibleTaskComputed />);

export const head: DocumentHead = { title: 'code before run: visible-task-computed' };
