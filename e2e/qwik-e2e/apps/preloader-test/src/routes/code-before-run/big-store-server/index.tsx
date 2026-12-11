import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import BigStoreServer from '~/components/fixtures/code-before-run/big-store-server';

export default component$(() => <BigStoreServer />);

export const head: DocumentHead = { title: 'code before run: big-store-server' };
