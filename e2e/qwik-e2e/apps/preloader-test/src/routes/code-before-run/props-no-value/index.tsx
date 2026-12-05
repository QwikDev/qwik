import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import PropsNoValue from '~/components/fixtures/code-before-run/props-no-value';

export default component$(() => <PropsNoValue />);

export const head: DocumentHead = { title: 'code before run: props-no-value' };
