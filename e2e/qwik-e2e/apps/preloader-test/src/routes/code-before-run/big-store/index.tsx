import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import BigStore from '~/components/fixtures/code-before-run/big-store';

export default component$(() => <BigStore />);

export const head: DocumentHead = { title: 'code before run: big-store' };
