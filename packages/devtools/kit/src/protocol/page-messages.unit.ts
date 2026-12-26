import { describe, expect, test } from 'vitest';
import { parseExtensionMessage, parsePageWindowMessage } from './page-messages';

const node = (id: string, children?: unknown[]) => ({ id, name: id, children });

function nest(depth: number, children?: unknown[]) {
  let tree: Record<string, unknown> = { id: 'leaf', children };
  for (let i = 0; i < depth; i++) {
    tree = { id: `n${i}`, children: [tree] };
  }
  return tree;
}

describe('page message schemas', () => {
  test('both channels bound VNode metadata and keep only the fields used for inspection', () => {
    const type = 'COMPONENT_TREE_UPDATE';
    const metadata = { 'q:id': '5', __colonId: '2', __qrlPath: 'src/App.tsx', __qrlChunk: 'app' };
    const parse = (props: unknown) => {
      const tree = [{ id: 'a', props }];
      return [
        parsePageWindowMessage({ type, source: 'qwik-devtools', tree }),
        parseExtensionMessage({ type, payload: tree }),
      ];
    };
    for (const props of [{ __qrlPath: 5 }, { __qrlChunk: {} }, { __colonId: 'x'.repeat(10001) }]) {
      expect(parse(props)).toEqual([null, null]);
    }
    const tree = [{ id: 'a', props: metadata }];
    expect(parse({ ...metadata, extra: { unused: true } })).toEqual([
      { type, source: 'qwik-devtools', tree },
      { type, payload: tree },
    ]);
  });

  test('empty metadata and picks must be objects', () => {
    const pick = (payload: unknown) => parseExtensionMessage({ type: 'ELEMENT_PICKED', payload });
    const tree = (props: unknown) =>
      parsePageWindowMessage({
        type: 'COMPONENT_TREE_UPDATE',
        source: 'qwik-devtools',
        tree: [{ id: 'a', props }],
      });
    expect(pick([])).toBeNull();
    expect(tree(['x'])).toBeNull();
    expect(pick({})).not.toBeNull();
    expect(tree({})).not.toBeNull();
  });

  test('limits error type length and accepts only valid container counts', () => {
    expect(
      parseExtensionMessage({ type: 'a'.repeat(10001) + '_ERROR', payload: { error: 'failed' } })
    ).toBeNull();
    const detect = (containerCount: number) =>
      parseExtensionMessage({
        type: 'QWIK_DETECTION_RESULT',
        payload: {
          detected: true,
          version: null,
          renderMode: null,
          containerState: null,
          base: null,
          manifestHash: null,
          containerCount,
          runtime: null,
        },
      });
    expect(detect(1)).not.toBeNull();
    for (const count of [Infinity, -1, 1.5]) {
      expect(detect(count)).toBeNull();
    }
  });

  test('a leaf with no children still fits at the depth limit', () => {
    const tree = nest(499, []);
    const parse = (node: unknown) =>
      parseExtensionMessage({ type: 'COMPONENT_TREE_UPDATE', payload: [node] });
    expect(parse(tree)).not.toBeNull();
    expect(parse({ id: 'root', children: [tree] })).toBeNull();
  });

  test('render durations and timestamps must survive JSON serialization', () => {
    const type = 'RENDER_EVENT';
    for (const invalid of [{ duration: Infinity }, { timestamp: -Infinity }]) {
      const event = { component: 'Counter', phase: 'csr', duration: 3, timestamp: 1, ...invalid };
      expect(parsePageWindowMessage({ type, source: 'qwik-devtools', event })).toBeNull();
      expect(parseExtensionMessage({ type, payload: event })).toBeNull();
    }
  });

  describe('parsePageWindowMessage', () => {
    test('accepts each known page message: a render event parses', () => {
      const event = { component: 'Counter', phase: 'csr', duration: 3, timestamp: 1 };

      expect(
        parsePageWindowMessage({ source: 'qwik-devtools', type: 'RENDER_EVENT', event })
      ).toEqual({ source: 'qwik-devtools', type: 'RENDER_EVENT', event });
    });

    test('rejects unknown types: an EVAL message returns null', () => {
      expect(
        parsePageWindowMessage({ source: 'qwik-devtools', type: 'EVAL', code: 'alert(1)' })
      ).toBeNull();
    });

    test('rejects malformed payloads: a tree update with a string tree returns null', () => {
      expect(
        parsePageWindowMessage({
          source: 'qwik-devtools',
          type: 'COMPONENT_TREE_UPDATE',
          tree: 'nope',
        })
      ).toBeNull();
    });

    test('rejects a tree update from another source: source "evil" returns null', () => {
      expect(
        parsePageWindowMessage({ source: 'evil', type: 'COMPONENT_TREE_UPDATE', tree: [] })
      ).toBeNull();
    });
  });

  describe('parseExtensionMessage', () => {
    test('accepts control messages: START_INSPECT parses', () => {
      expect(parseExtensionMessage({ type: 'START_INSPECT' })).toEqual({ type: 'START_INSPECT' });
    });

    test('accepts error replies: PAGE_CHANGED_ERROR with an error string parses', () => {
      expect(
        parseExtensionMessage({ type: 'PAGE_CHANGED_ERROR', payload: { error: 'boom' } })
      ).toEqual({ type: 'PAGE_CHANGED_ERROR', payload: { error: 'boom' } });
    });

    test('rejects a message without a type: an empty object returns null', () => {
      expect(parseExtensionMessage({})).toBeNull();
      expect(parseExtensionMessage(null)).toBeNull();
    });

    test('rejects a render event without its payload: { type: "RENDER_EVENT" } returns null', () => {
      expect(parseExtensionMessage({ type: 'RENDER_EVENT' })).toBeNull();
    });

    test('rejects a tree update whose payload is not an array: payload "x" returns null', () => {
      expect(parseExtensionMessage({ type: 'COMPONENT_TREE_UPDATE', payload: 'x' })).toBeNull();
    });

    test('bounds tree depth: a tree nested 1000 levels deep returns null (D3)', () => {
      expect(
        parseExtensionMessage({ type: 'COMPONENT_TREE_UPDATE', payload: [nest(1000)] })
      ).toBeNull();
    });

    test('bounds tree size: 60000 sibling nodes returns null (D3)', () => {
      const payload = [
        node(
          'root',
          Array.from({ length: 60_000 }, (_, i) => node(`c${i}`))
        ),
      ];

      expect(parseExtensionMessage({ type: 'COMPONENT_TREE_UPDATE', payload })).toBeNull();
    });

    test('checks payload size even when an extra tree field is present', () => {
      const payload = [
        node(
          'root',
          Array.from({ length: 60_000 }, (_, i) => node(`c${i}`))
        ),
      ];

      expect(
        parseExtensionMessage({
          type: 'COMPONENT_TREE_UPDATE',
          payload,
          tree: [{ id: 'small' }],
        })
      ).toBeNull();
    });

    test('stops on a cyclic tree: a node that is its own child returns null (D3)', () => {
      const cyclic: Record<string, unknown> = { id: 'a' };
      cyclic.children = [cyclic];

      expect(
        parseExtensionMessage({ type: 'COMPONENT_TREE_UPDATE', payload: [cyclic] })
      ).toBeNull();
    });

    test('tolerates new optional fields: a tree node with an extra field still parses (D2)', () => {
      const parsed = parseExtensionMessage({
        type: 'COMPONENT_TREE_UPDATE',
        payload: [{ id: 'a', name: 'App', futureField: 1 }],
      });

      expect(parsed).toEqual({
        type: 'COMPONENT_TREE_UPDATE',
        payload: [{ id: 'a', name: 'App' }],
      });
    });
  });
});
