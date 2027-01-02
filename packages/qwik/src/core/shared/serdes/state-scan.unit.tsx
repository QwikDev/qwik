import { component$, useSignal } from '@qwik.dev/core';
import { ssrRenderToDom } from '@qwik.dev/core/testing';
import { describe, expect, it } from 'vitest';
import {
  createSerializationContext,
  getBinaryStream,
  serializeBinaryState,
  serializeBinaryStatePatch,
} from '../../../serializer';
import type { DomContainer } from '../../client/dom-container';
import { vnode_isVNode } from '../../client/vnode-utils';
import { OnRenderProp } from '../utils/markers';
import { createStore } from '../../reactive-primitives/impl/store';
import { _wrapProp } from '../../reactive-primitives/internal-api';
import {
  createAsyncQrl,
  createComputed$,
  createSerializer$,
  createSignal,
} from '../../reactive-primitives/signal.public';
import { StoreFlags } from '../../reactive-primitives/types';
import { _fnSignal } from '../qrl/inlined-fn';
import { inlinedQrl } from '../qrl/qrl';
import { BinaryStateReader } from './binary-state';
import { TypeIds } from './constants';
import { SERIALIZER_PROXY_UNWRAP, wrapBinaryStateProxy } from './deser-proxy';
import { preprocessState } from './preprocess-state';
import { _createDeserializeContainer, _deserialize } from './serdes.public';
import { getPageState, rootOf } from './page-state';
import {
  JsonStateCursor,
  scanQrlText,
  scanRoot,
  setPageStateCursor,
  type RootScan,
  type StateCursor,
} from './state-scan';

const newContext = () =>
  createSerializationContext(
    null,
    null,
    () => '',
    () => {},
    new WeakMap<any, any>()
  );

const serializeJson = async (roots: unknown[]): Promise<string> => {
  const context = newContext();
  for (let i = 0; i < roots.length; i++) {
    context.$addRoot$(roots[i]);
  }
  await context.$serialize$();
  return context.$writer$.toString();
};

const serializeBinary = async (roots: unknown[]): Promise<string> => {
  const context = newContext();
  for (let i = 0; i < roots.length; i++) {
    context.$addRoot$(roots[i]);
  }
  const pieces: string[] = [];
  context.$setWriter$({
    write: (text) => void pieces.push(text),
    writeRootRef() {},
    writeRootRefPath() {},
    writeRootRefDelta() {},
    toString: () => pieces.join(''),
  });
  await serializeBinaryState(context);
  return pieces.join('');
};

const jsonCursor = (data: unknown[]): JsonStateCursor => {
  const container = {
    $getObjectById$: () => undefined,
    $getForwardRef$: () => undefined,
    getSyncFn: () => () => {},
    $storeProxyMap$: new WeakMap(),
    element: null,
    $forwardRefs$: null,
  };
  preprocessState(data, container);
  return new JsonStateCursor(data, container);
};

const scanEvery = (cursor: StateCursor, rootCount: number): RootScan[] => {
  const scans: RootScan[] = [];
  for (let i = 0; i < rootCount; i++) {
    scans.push(scanRoot(cursor, i));
  }
  return scans;
};

const valuesOfTheTypesThatHoldCode = () => {
  const count = createSignal(1);
  const double = createComputed$(() => count.value * 2);
  const store = createStore(null, { count, rows: [{ qty: 1 }] }, StoreFlags.RECURSIVE);
  const save = inlinedQrl(() => store, 'save_qrl', [store, double]);
  const form = new FormData();
  form.set('qty', '1');
  return [
    { count, double },
    [store, save],
    new Map<unknown, unknown>([['double', double]]),
    new Set([count]),
    new Date(0),
    new URL('http://localhost/'),
    new Error('failed'),
    10n,
    count,
    double,
    store,
    save,
    createAsyncQrl(inlinedQrl(async () => count.value, 'loaded_qrl', [count])),
    createSerializer$({ deserialize: (qty: number) => ({ qty }), serialize: (row) => row.qty }),
    _wrapProp(store, 'count'),
    _fnSignal((p0: { value: number }) => p0.value + 1, [count], 'p0.value+1'),
    Promise.resolve(double),
    <button onClick$={save}>{count}</button>,
    component$(() => <p>row</p>),
    new Uint8Array([1, 2]),
    /qty/g,
    new URLSearchParams('qty=1'),
    form,
  ];
};

const reachOf = (cursor: StateCursor, rootId: number) => {
  const qrls = new Set<string>();
  const seen = new Set([rootId]);
  const stack = [rootId];
  let hosts = 0;
  while (stack.length) {
    const scan = scanRoot(cursor, stack.pop()!);
    hosts += scan.$hosts$.length;
    for (let i = 0; i < scan.$qrls$.length; i += 2) {
      qrls.add(`${cursor.$rootString$(scan.$qrls$[i])}#${cursor.$rootString$(scan.$qrls$[i + 1])}`);
    }
    for (let i = 0; i < scan.$refs$.length; i++) {
      if (!seen.has(scan.$refs$[i])) {
        seen.add(scan.$refs$[i]);
        stack.push(scan.$refs$[i]);
      }
    }
  }
  return { qrls: Array.from(qrls).sort(), hosts };
};

const rootsOf = (container: DomContainer) => {
  const target = ((container as any).$stateData$ as any)[SERIALIZER_PROXY_UNWRAP] as unknown[];
  return { count: target.length, restored: () => target.filter((v) => v !== undefined).length };
};

describe('server-written state', () => {
  describe('JSON and binary state give the same scan', () => {
    it.runIf(__EXPERIMENTAL__.binaryState)(
      'lists the same roots, QRLs and components for every root: a state holding signals, stores, QRLs, JSX, a promise, a component and plain values scans the same on both forms',
      async () => {
        const roots = valuesOfTheTypesThatHoldCode();
        const data = JSON.parse(await serializeJson(roots));
        const reader = new BinaryStateReader(await serializeBinary(roots));

        for (let i = 0; i < roots.length; i++) {
          expect(reachOf(reader, i), String(i)).toEqual(reachOf(jsonCursor(data), i));
        }
        expect(reachOf(reader, 1).qrls).toHaveLength(2);
        expect(reachOf(reader, 1).qrls).toContain('mock-chunk#save_qrl');
      }
    );

    it('lists a component subscribed to a signal as one that may render, not as a root to follow: a signal read in Counter render lists Counter', async () => {
      const Counter = component$(() => {
        const count = useSignal(0);
        if (count.value > 1) {
          return <p>many</p>;
        }
        return <button onClick$={() => count.value++}>few</button>;
      });
      const { container } = await ssrRenderToDom(<Counter />);
      const { $cursor$: cursor } = getPageState(container)!;
      const scans = scanEvery(cursor, rootsOf(container).count);
      const withHosts = scans.filter((scan) => scan.$hosts$.length);

      expect(withHosts).toHaveLength(1);
      expect(withHosts[0].$refs$).toEqual([]);
      const [host] = withHosts[0].$hosts$;
      const vnode = vnode_isVNode(host) ? host : container.vNodeLocate(host as any);
      expect(container.getHostProp(vnode as any, OnRenderProp)).toBeTruthy();
    });

    it("reads a QRL's chunk, symbol and captures from its text: '7#1#3 1' lists roots 11 and 12", () => {
      const scan: RootScan = { $refs$: [], $qrls$: [], $hosts$: [] };

      scanQrlText(scan, '7#1#3 1');

      expect(scan.$qrls$).toEqual([7, 8]);
      expect(scan.$refs$).toEqual([11, 12]);
    });
  });

  describe('the payload items a scan follows', () => {
    it("follows an item it doesn't know: an extra item in a computed's payload holding a root lists that root", () => {
      const data = [
        TypeIds.ComputedSignal,
        [
          TypeIds.QRL,
          '1#1',
          TypeIds.Constant,
          0,
          TypeIds.Plain,
          2,
          TypeIds.Plain,
          0,
          TypeIds.RootRef,
          '3',
        ],
        TypeIds.Plain,
        'chunk',
        TypeIds.Plain,
        'symbol',
        TypeIds.Object,
        [],
      ];

      expect(scanRoot(jsonCursor(data), 0).$refs$).toEqual([3]);
    });

    it("skips a signal's owner: item 3 of a computed is not listed", () => {
      const data = [
        TypeIds.ComputedSignal,
        [TypeIds.QRL, '1#1', TypeIds.Constant, 0, TypeIds.Plain, 2, TypeIds.RootRef, '3'],
        TypeIds.Plain,
        'chunk',
        TypeIds.Plain,
        'symbol',
        TypeIds.Object,
        [],
      ];

      const scan = scanRoot(jsonCursor(data), 0);

      expect(scan.$refs$).toEqual([]);
      expect(scan.$qrls$).toEqual([1, 2]);
    });
  });

  describe('reading without restoring', () => {
    it('restores nothing: scanning every root of the test state leaves every root unrestored', async () => {
      const Store = component$(() => {
        const count = useSignal(1);
        const store = { count, double: createComputed$(() => count.value * 2) };
        return <button onClick$={() => store.count.value++}>{store.double.value}</button>;
      });
      const { container } = await ssrRenderToDom(<Store />);
      const { count, restored } = rootsOf(container);
      const restoredBefore = restored();

      scanEvery(getPageState(container)!.$cursor$, count);

      expect(restored()).toBe(restoredBefore);
    });

    it.runIf(__EXPERIMENTAL__.binaryState)(
      'leaves the binary reader where it was: a scan in the middle of a restore moves neither its position nor its work budget',
      async () => {
        const reader = new BinaryStateReader(await serializeBinary(valuesOfTheTypesThatHoldCode()));
        (reader as any).$seek$(reader.$rootEnds$[3]);
        (reader as any).$unitsRead$ = 7;

        scanEvery(reader, reader.$rootEnds$.length);

        expect((reader as any).$pos$).toBe(reader.$rootEnds$[3]);
        expect((reader as any).$unitsRead$).toBe(7);
      }
    );
  });

  describe('a JSON root restored since', () => {
    const restoredJsonState = async () => {
      const data = JSON.parse(await serializeJson(valuesOfTheTypesThatHoldCode()));
      const container = _createDeserializeContainer(data);
      setPageStateCursor(container, new JsonStateCursor(data, container));
      const scanBefore = scanRoot(jsonCursor(JSON.parse(JSON.stringify(data))), 1);
      return { container, scanBefore, state: getPageState(container)! };
    };

    it('scans it before the JSON proxy overwrites it: reading root 1 keeps its scan', async () => {
      const { container, scanBefore, state } = await restoredJsonState();

      void (container as any).$state$[1];

      expect(state.$scans$.get(1)).toEqual(scanBefore);
    });

    it('scans it before a value set from outside overwrites it: setting root 1 keeps the scan from before the write', async () => {
      const { container, scanBefore, state } = await restoredJsonState();

      (container as any).$state$[1] = 'replaced';

      expect(state.$scans$.get(1)).toEqual(scanBefore);
    });
  });
});

const jsonPage = async (roots: unknown[]) => {
  const data = JSON.parse(await serializeJson(roots));
  const container = _createDeserializeContainer(data);
  setPageStateCursor(container, new JsonStateCursor(data, container));
  return (container as any).$state$ as any[];
};

const binaryPage = (reader: BinaryStateReader) => {
  const container = {
    $getObjectById$: (id: number | string) => state[Number(id)],
    $getForwardRef$: () => undefined,
    getSyncFn: () => () => {},
    $storeProxyMap$: new WeakMap(),
    element: null,
    $forwardRefs$: reader.$forwardRefs$,
  };
  setPageStateCursor(container, reader);
  const state = wrapBinaryStateProxy(container as any, reader) as any[];
  return state;
};

const pages = [
  ['JSON', async (roots: unknown[]) => jsonPage(roots)],
  ...(__EXPERIMENTAL__.binaryState
    ? [
        [
          'binary',
          async (roots: unknown[]) =>
            binaryPage(new BinaryStateReader(await serializeBinary(roots))),
        ] as const,
      ]
    : []),
] as const;

describe('where a live value came from', () => {
  it.runIf(__EXPERIMENTAL__.binaryState)(
    'records a root the binary proxy restores: reading root 3 maps its object to 3',
    async () => {
      const state = binaryPage(
        new BinaryStateReader(await serializeBinary(valuesOfTheTypesThatHoldCode()))
      );

      expect(rootOf.get(state[3])).toBe(3);
    }
  );

  it('records a root the JSON proxy restores: reading root 3 maps its object to 3', async () => {
    const state = await jsonPage(valuesOfTheTypesThatHoldCode());

    expect(rootOf.get(state[3])).toBe(3);
  });

  it.runIf(__EXPERIMENTAL__.binaryState)(
    'records a root a streamed Pending boundary adds: root 1 from a patch maps its object to 1',
    async () => {
      const context = newContext();
      context.$addRoot$({ shell: 1 });
      const shellPieces: string[] = [];
      context.$setWriter$({
        write: (text) => void shellPieces.push(text),
        writeRootRef() {},
        writeRootRefPath() {},
        writeRootRefDelta() {},
        toString: () => shellPieces.join(''),
      });
      await serializeBinaryState(context);
      const rootIds: number[] = [];
      context.$onAddRoot$ = (rootId) => rootIds.push(rootId);
      context.$addRoot$({ late: 2 });
      const patchPieces: string[] = [];
      context.$setWriter$({
        write: (text) => void patchPieces.push(text),
        writeRootRef() {},
        writeRootRefPath() {},
        writeRootRefDelta() {},
        toString: () => patchPieces.join(''),
      });
      await serializeBinaryStatePatch(
        context,
        getBinaryStream(context),
        1,
        rootIds,
        undefined,
        (rootId) => rootId
      );
      const reader = new BinaryStateReader(shellPieces.join(''));
      reader.$restoredByOffset$ = new Map();
      const state = binaryPage(reader);
      reader.$addPatch$(patchPieces.join(''));

      expect(rootOf.get(state[1])).toBe(1);
    }
  );

  it.each(pages)(
    'records an inline value by the root it was written in: a context value { total } inside root 0 maps to 0, on %s state',
    async (_form, page) => {
      const count = createSignal(1);
      const context = { total: createComputed$(() => count.value * 2) };
      const state = await page([{ context }]);

      expect(rootOf.get(state[0].context)).toBe(0);
    }
  );

  it.each(pages)(
    'records an inline value holding a reference to another root: a box { shared } inside root 0 maps to 0, on %s state',
    async (_form, page) => {
      const shared = { n: 1 };
      const state = await page([{ box: { shared } }, shared]);

      expect(rootOf.get(state[0].box)).toBe(0);
    }
  );

  it.each(pages)(
    'records an inline value holding only a QRL: a box { save } inside root 0 maps to 0, on %s state',
    async (_form, page) => {
      const save = inlinedQrl(() => 1, 'save_qrl');
      const state = await page([{ box: { save } }]);

      expect(rootOf.get(state[0].box)).toBe(0);
    }
  );

  it.each(pages)(
    'records an inline value holding an object two roots share: a box { shared } inside root 0 maps to 0, on %s state',
    async (_form, page) => {
      const shared = { n: 1 };
      const state = await page([{ box: { shared } }, { again: shared }]);

      expect(rootOf.get(state[0].box)).toBe(0);
    }
  );

  it.each(pages)(
    'records nothing for an inline value holding only plain data: a row { id, name, tags } inside root 0 maps to no root, on %s state',
    async (_form, page) => {
      const state = await page([{ rows: [{ id: 1, name: 'product 1', tags: ['a', 'b'] }] }]);

      expect(rootOf.has(state[0].rows)).toBe(false);
      expect(rootOf.has(state[0].rows[0])).toBe(false);
      expect(rootOf.has(state[0].rows[0].tags)).toBe(false);
    }
  );

  it("records nothing for a _deserialize payload: a server function's result maps to no root", async () => {
    const result = await _deserialize<{ row: object }>(await serializeJson([{ row: { id: 1 } }]));

    expect(rootOf.has(result)).toBe(false);
    expect(rootOf.has(result.row)).toBe(false);
  });
});
