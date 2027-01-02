import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import LabelAndPanel from '~/components/fixtures/code-before-run/label-and-panel';

export default component$(() => <LabelAndPanel />);

export const head: DocumentHead = { title: 'code before run: label-and-panel' };
