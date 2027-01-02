import { QRL_COMPONENT_CONTEXT, QRL_COMPONENT_SUFFIX } from '@qwik.dev/devtools/kit';
import perfRuntime from './perfRuntime';

const qwikComponentProxy = `${perfRuntime}
// Only time component renders, skipping tasks and handlers.
const __qwik_wrap_render__ = (fn, name, qrl, source, version) =>
  qrl?.dev?.displayName?.endsWith(${JSON.stringify(QRL_COMPONENT_SUFFIX)})
    ? __qwik_wrap__(fn, name, source + "_" + name, ${JSON.stringify(QRL_COMPONENT_CONTEXT)}, version)
    : fn;

// Resolve the live binding at call time, including for cyclic module graphs.
const __qwik_wrap_import__ = (read, ...metadata) => {
  const binding = new Proxy((function () {}).bind(null), {
    apply: (_, receiver, args) => Reflect.apply(read(), receiver, args),
    get(_, key, receiver) {
      const fn = read();
      return Reflect.get(fn, key, receiver === timed ? fn : receiver);
    },
    set(_, key, value, receiver) {
      const fn = read();
      return Reflect.set(fn, key, value, receiver === timed ? fn : receiver);
    },
    defineProperty(target, key, descriptor) {
      const fn = read();
      if (!Reflect.defineProperty(fn, key, descriptor)) return false;
      const actual = Reflect.getOwnPropertyDescriptor(fn, key);
      return actual.configurable || Reflect.defineProperty(target, key, actual);
    },
    has: (_, key) => Reflect.has(read(), key),
    deleteProperty: (_, key) => Reflect.deleteProperty(read(), key),
    ownKeys: () => Reflect.ownKeys(read()),
    preventExtensions(target) {
      const fn = read();
      if (!Reflect.preventExtensions(fn)) return false;
      // Proxy invariants require matching keys after Object.freeze or Object.seal.
      Object.defineProperties(target, Object.getOwnPropertyDescriptors(fn));
      return Reflect.preventExtensions(target);
    },
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(read(), key);
      if (descriptor && !descriptor.configurable) Reflect.defineProperty(target, key, descriptor);
      return descriptor;
    },
    construct(_, args, newTarget) {
      const fn = read();
      return Reflect.construct(fn, args, newTarget === binding ? fn : newTarget);
    },
  });
  const timed = __qwik_wrap__(binding, ...metadata);
  return timed;
};

export { __qwik_wrap__, __qwik_wrap_render__, __qwik_wrap_import__ };
`;

export default qwikComponentProxy;
