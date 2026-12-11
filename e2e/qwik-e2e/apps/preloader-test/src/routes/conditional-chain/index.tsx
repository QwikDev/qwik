import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ConditionalChain from '~/components/fixtures/conditional-chain';

export default component$(() => <ConditionalChain />);

export const head: DocumentHead = { title: 'conditional chain' };
