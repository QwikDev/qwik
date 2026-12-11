import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import NestedStore from '~/components/fixtures/code-before-run/nested-store';

export default component$(() => <NestedStore />);

export const head: DocumentHead = { title: 'code before run: nested-store' };
