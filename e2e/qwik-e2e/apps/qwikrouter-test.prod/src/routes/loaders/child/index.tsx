import { $, component$, isBrowser } from '@qwik.dev/core';
import { routeLoaderQrl } from '@qwik.dev/router';
import { useDynamicSession } from '../../plugin@dynamic-session';

if (isBrowser) {
  document.documentElement.dataset.childModuleExecuted = 'true';
}

export const useQrlLoader = routeLoaderQrl(
  $(() => 'qrl loader'),
  { blocking: true }
);

export default component$(() => {
  const qrlLoader = useQrlLoader();
  const session = useDynamicSession();

  return (
    <>
      <div id="prod-qrl-loader">{qrlLoader.value}</div>
      <div id="prod-session-user">{session.value ?? 'No user'}</div>
    </>
  );
});
