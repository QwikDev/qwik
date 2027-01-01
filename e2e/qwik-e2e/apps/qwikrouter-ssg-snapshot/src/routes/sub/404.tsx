import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => {
  return (
    <>
      <h1 data-ssg-404-page="">Sub Not Found</h1>
      <Link href="/" prefetch={false}>
        Home
      </Link>
    </>
  );
});
