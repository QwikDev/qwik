import { component$ } from '@qwik.dev/core';
import { Form, Link } from '@qwik.dev/router';
import { useAddToCart } from '../layout';

export default component$(() => {
  const addToCart = useAddToCart();
  return (
    <>
      <Link href="/router-recipe/products/mug/">Mug</Link>
      <Link href="/router-recipe/products/teapot/">Teapot</Link>
      <Link href="/router-recipe/">Home</Link>
      <Form action={addToCart}>
        <button>Add to cart</button>
      </Form>
    </>
  );
});
