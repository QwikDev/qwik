import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import PropsRestore from '~/components/fixtures/code-before-run/props-restore';

export default component$(() => <PropsRestore />);

export const head: DocumentHead = { title: 'code before run: props-restore' };
