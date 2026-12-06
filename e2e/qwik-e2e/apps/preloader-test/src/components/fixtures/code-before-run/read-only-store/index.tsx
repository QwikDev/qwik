import { component$, useSignal, useStore } from '@qwik.dev/core';
import { Footer, Header, Sidebar } from './themed';

export default component$(() => {
  const settings = useStore({ theme: 'light' });
  const shown = useSignal('');
  return (
    <section class="fixture" data-fixture="code-before-run/read-only-store">
      <h2>a handler that only reads a store three components subscribe to</h2>
      <button data-testid="trigger" onClick$={() => (shown.value = settings.theme)}>
        Read the theme
      </button>
      <Header settings={settings} />
      <Sidebar settings={settings} />
      <Footer settings={settings} />
      <output data-testid="result" data-done={shown.value ? '' : undefined}>
        {shown.value}
      </output>
    </section>
  );
});
