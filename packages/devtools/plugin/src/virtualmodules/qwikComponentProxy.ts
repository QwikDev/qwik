import { QRL_COMPONENT_CONTEXT, QRL_COMPONENT_SUFFIX } from '@qwik.dev/devtools/kit';
import perfRuntime from './perfRuntime';

const qwikComponentProxy = `${perfRuntime}
// Only time component renders, skipping tasks and handlers.
const __qwik_wrap_render__ = (fn, name, qrl, source, version) =>
  qrl?.dev?.displayName?.endsWith(${JSON.stringify(QRL_COMPONENT_SUFFIX)})
    ? __qwik_wrap__(fn, name, source + "_" + name, ${JSON.stringify(QRL_COMPONENT_CONTEXT)}, version)
    : fn;

// Resolve the live binding at call time, including for cyclic module graphs.
const __qwik_wrap_import__ = (read, ...metadata) => __qwik_wrap__(
  new Proxy(function () {}, {
    apply: (_, receiver, args) => Reflect.apply(read(), receiver, args),
    get: (_, key) => Reflect.get(read(), key),
    construct: (_, args, newTarget) => Reflect.construct(read(), args, newTarget),
  }),
  ...metadata
);

export { __qwik_wrap__, __qwik_wrap_render__, __qwik_wrap_import__ };
`;

export default qwikComponentProxy;
