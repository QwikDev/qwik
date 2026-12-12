import perfRuntime from './perfRuntime';

const qwikComponentProxy = `${perfRuntime}
// Only render segments end in \`_component\`; skip tasks and handlers.
const __qwik_wrap_render__ = (fn, name, qrl, source) =>
  qrl?.dev?.displayName?.endsWith('_component')
    ? __qwik_wrap__(fn, name, source + "_" + name)
    : fn;

export { __qwik_wrap__, __qwik_wrap_render__ };
`;

export default qwikComponentProxy;
