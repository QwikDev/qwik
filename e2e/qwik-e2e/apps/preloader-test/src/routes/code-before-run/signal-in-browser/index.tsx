import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import SignalInBrowser from '~/components/fixtures/code-before-run/signal-in-browser';

export default component$(() => <SignalInBrowser />);

export const head: DocumentHead = { title: 'code before run: signal-in-browser' };
