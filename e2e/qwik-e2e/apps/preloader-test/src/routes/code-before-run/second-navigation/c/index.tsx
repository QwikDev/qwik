import { component$ } from '@qwik.dev/core';
import type { DocumentHead } from '@qwik.dev/router';
import { NavPage } from '~/components/fixtures/navigation/nav-page';

export default component$(() => <NavPage fixture="code-before-run/second-navigation-c" />);

export const head: DocumentHead = { title: 'a second navigation, page c' };
