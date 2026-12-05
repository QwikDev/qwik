import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import OneStore from '~/components/fixtures/code-before-run/one-store';

export default component$(() => <OneStore />);

export const head: DocumentHead = { title: 'code before run: one-store' };
