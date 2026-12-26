import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import TimerMade from '~/components/fixtures/code-before-run/timer-made';

export default component$(() => <TimerMade />);

export const head: DocumentHead = { title: 'code before run: timer-made' };
