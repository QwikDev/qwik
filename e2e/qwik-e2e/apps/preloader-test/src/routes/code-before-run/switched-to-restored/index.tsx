import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import SwitchedToRestored from '~/components/fixtures/code-before-run/switched-to-restored';

export default component$(() => <SwitchedToRestored />);

export const head: DocumentHead = { title: 'code before run: switched-to-restored' };
