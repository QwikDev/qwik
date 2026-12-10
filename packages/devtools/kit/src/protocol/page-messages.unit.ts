import { describe, expect, test } from 'vitest';
import { parseExtensionMessage, parsePageWindowMessage } from './page-messages';

const node = (id: string, children?: unknown[]) => ({ id, name: id, children });

function nest(depth: number) {
  let tree: Record<string, unknown> = { id: 'leaf' };
  for (let i = 0; i < depth; i++) {
    tree = { id: `n${i}`, children: [tree] };
  }
  return tree;
}

describe('page message schemas', () => {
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
