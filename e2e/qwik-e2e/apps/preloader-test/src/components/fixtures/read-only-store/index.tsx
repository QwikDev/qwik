import { component$, useSignal, useStore } from '@qwik.dev/core';
import { Footer, Header, Sidebar } from './themed';

export default component$(() => {
  const settings = useStore({ theme: 'light' });
  const label = useSignal('');
  return (
    <section class="fixture" data-fixture="read-only-store">
      <h2>read-only store</h2>
      <button data-testid="trigger" onClick$={() => (label.value = `theme: ${settings.theme}`)}>
        Read the theme
      </button>
      <output data-testid="result" data-done={label.value ? '' : undefined}>
        {label.value}
      </output>
      <Header settings={settings} />
      <Sidebar settings={settings} />
      <Footer settings={settings} />
    </section>
  );
});
