import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import WrappedInBrowser from '~/components/fixtures/code-before-run/wrapped-in-browser';

export default component$(() => <WrappedInBrowser />);

export const head: DocumentHead = { title: 'code before run: wrapped-in-browser' };
