import { component$ } from '@qwik.dev/core';
import { useLocation } from '@qwik.dev/router';

export default component$(() => <p id="infix-result">Reviews {useLocation().params.product}</p>);
