import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import MountedTask from '~/components/fixtures/code-before-run/mounted-task';

export default component$(() => <MountedTask />);

export const head: DocumentHead = { title: 'code before run: mounted-task' };
