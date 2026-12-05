import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import ParentSwitch from '~/components/fixtures/code-before-run/parent-switch';

export default component$(() => <ParentSwitch />);

export const head: DocumentHead = { title: 'code before run: parent-switch' };
