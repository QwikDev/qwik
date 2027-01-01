import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useSlow = routeLoader$(() => 'done', { id: 'slow-view-transition' });

export default component$(() => <p id="slow-content">{useSlow().value}</p>);
