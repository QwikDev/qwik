import { component$ } from '@qwik.dev/core';
import { Link, useLocation } from '@qwik.dev/router';

export default component$(() => {
  const { product } = useLocation().params;
  return (
    <>
      <p id="infix-result">Product {product}</p>
      <Link id="infix-reviews" href={`../${product}-reviews/`}>
        Reviews
      </Link>
    </>
  );
});
