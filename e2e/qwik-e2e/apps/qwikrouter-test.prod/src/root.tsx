import { RouterOutlet, useQwikRouter } from '@qwik.dev/router';
import { RouterHead } from './components/router-head/router-head';
import { component$, useServerData } from '@qwik.dev/core';
import './global.css';

export default component$(function Root() {
  useQwikRouter();
  // Opt into plain link interception via the initial URL for e2e.
  const url = useServerData<string>('url');
  const interceptLinks = !!url && new URL(url).searchParams.has('interceptlinks');
  return (
    <>
      <head>
        <meta charset="utf-8" />
        <RouterHead />
      </head>
      <body>
        <RouterOutlet interceptLinks={interceptLinks} />
      </body>
    </>
  );
});
