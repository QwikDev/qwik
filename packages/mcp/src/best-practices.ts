// e2e/adapters-e2e/tests/router-recipe.spec.ts builds and checks the router recipe below.
export const bestPractices = `# Qwik coding practices

- Use @qwik.dev/core APIs and @qwik.dev/router when Router is installed. This guide is bundled with the MCP package; check its version against the project.
- Use component$ for components and $ boundaries for code that should load on demand. Captures crossing a $ boundary must be serializable.
- Prefer component$ over inline components (plain functions). Use an inline component when its caller needs to inspect the rendered children, such as a route filling named layout slots.
- Use <Slot /> inside component$ to project child content. Do not use props.children for projection.
- Avoid reading signals, stores, or reactive props directly in a component body: that subscribes the whole component and causes rerenders. Read them in JSX or inside useComputed$ to keep updates narrow.
- Capture only the serializable values a $ boundary needs. Prefer a small field over capturing its entire object when possible.
- Use useTask$ for tracked work that can run during server rendering. Use useVisibleTask$ only when browser-only work is necessary.
- Use Qwik Router's routeLoader$ for route data and routeAction$ for submissions. Keep secrets and server-only logic on the server.
- Qwik resumes from serialized state. Avoid eager client work that reruns the component tree on startup.

## Router data flow

A cart count kept in a cookie, shown by the root layout and changed by a form, with the default router options:

\`\`\`tsx
// src/routes/layout.tsx
import { component$, Slot } from '@qwik.dev/core';
import { routeAction$, routeLoader$ } from '@qwik.dev/router';

export const useCartCount = routeLoader$(({ cookie }) => cookie.get('cart')?.number() || 0);

export const useAddToCart = routeAction$(
  (_, { cookie }) => {
    const count = (cookie.get('cart')?.number() || 0) + 1;
    cookie.set('cart', String(count), { path: '/' });
    return { count };
  },
  { invalidate: [useCartCount] }
);

export default component$(() => {
  const cartCount = useCartCount();
  return (
    <>
      <header>Cart: {cartCount.value}</header>
      <Slot />
    </>
  );
});

// src/routes/products/index.tsx
import { component$ } from '@qwik.dev/core';
import { Form, Link } from '@qwik.dev/router';
import { useAddToCart } from '../layout';

export default component$(() => {
  const addToCart = useAddToCart();
  return (
    <>
      <Link href="/products/mug/">Mug</Link>
      <Form action={addToCart}>
        <button>Add to cart</button>
      </Form>
    </>
  );
});

// src/routes/products/[id]/index.tsx
import { component$ } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

const products = [{ id: 'mug', name: 'Mug' }];

export const useProduct = routeLoader$(({ params, fail }) => {
  const product = products.find((p) => p.id === params.id);
  if (!product) {
    return fail(404, { message: 'Product not found' });
  }
  return product;
});

export default component$(() => {
  const product = useProduct();
  return product.value.failed ? <p>{product.value.message}</p> : <h1>{product.value.name}</h1>;
});

// src/routes/index.tsx
import { component$ } from '@qwik.dev/core';
import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = ({ redirect }) => {
  throw redirect(302, '/products/');
};

export default component$(() => null);
\`\`\`

- A layout's routeLoader$ runs on the server for every page under it, on the first request and on each client navigation. Read cookie and request.headers from its request event. params only holds the params in the layout's own path, so read [id] in that page's loader. headers on the request event are the response headers. search_docs "routeLoader$"
- Without JavaScript, <Form action={addToCart}> posts a plain HTML form; with JavaScript, it calls the action without reloading the page. A routeAction$ exported from a layout works on every page under it. search_docs "Form action"
- After an action, the router refetches the current page's loaders, layout loaders included (all but cacheControl: 'immutable' ones). A hovered Link can prefetch that loader first, and the refetch can reuse the prefetch, so the count stays stale. invalidate: [useCartCount] makes that loader skip the prefetch cache. Don't cache the cookie in sharedMap or a signal. search_docs "When does the loader re-run"
- To redirect /, throw redirect() from an onGet in src/routes/index.tsx and keep a default component export there. That redirect runs on a full page load. A client Link to / does not run the index onGet, so the URL stays / and only the layout renders; point in-app links at /products/. A production build fetches the root layout's loaders from /, and an index without a component would answer those requests with its redirect, so the count would stop updating. Put this redirect on the index route, not in the layout onGet that the redirects guide uses for many paths. search_docs "Redirects"
- For an unknown param, return fail(404, { message }) from the loader and render the message when product.value.failed is set. The page answers 404, and a client navigation shows the message inside the layout. throw error(404) also answers 404 on a direct load, but a client navigation then throws while rendering and leaves the page empty. Catch needs an experimental flag. search_docs "Signaling failure from a loader"
- Page URLs end with a slash by default (trailingSlash: true), and /products answers a 301 to /products/. Write links and redirects with the slash. search_docs "trailingSlash"

Use search_docs and get_doc for complete, versioned guidance and API details.
`;
