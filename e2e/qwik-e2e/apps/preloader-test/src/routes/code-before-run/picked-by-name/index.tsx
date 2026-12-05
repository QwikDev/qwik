import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import PickedByName from '~/components/fixtures/code-before-run/picked-by-name';

export default component$(() => <PickedByName />);

export const head: DocumentHead = { title: 'code before run: picked-by-name' };
