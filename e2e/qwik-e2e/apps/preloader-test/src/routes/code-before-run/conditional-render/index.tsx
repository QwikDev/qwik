import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ConditionalRender from '~/components/fixtures/code-before-run/conditional-render';

export default component$(() => <ConditionalRender />);

export const head: DocumentHead = { title: 'code before run: conditional-render' };
