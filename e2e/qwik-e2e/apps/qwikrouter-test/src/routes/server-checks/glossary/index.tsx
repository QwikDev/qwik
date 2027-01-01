import { component$, Pending } from '@qwik.dev/core';
import { routeLoader$ } from '@qwik.dev/router';

export const useGlossary = routeLoader$(() => ({ term: 'Resumability' }), {
  id: 'server-checks-glossary',
  blocking: true,
  cacheControl: 'immutable',
});

const GlossaryTerm = component$(() => {
  const glossary = useGlossary();
  return <p id="server-checks-glossary-term">{glossary.value.term}</p>;
});

export default component$(() => (
  <div>
    <h1 id="server-checks-glossary">Glossary</h1>
    <Pending fallback$={() => <p id="server-checks-glossary-loading">Loading</p>} delay={0}>
      <GlossaryTerm />
    </Pending>
  </div>
));
