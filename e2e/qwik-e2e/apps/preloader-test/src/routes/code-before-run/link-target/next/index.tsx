import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import { Next } from '~/components/fixtures/code-before-run/link-target/next';

export default component$(() => <Next />);

export const head: DocumentHead = { title: 'code before run: link-target next' };
