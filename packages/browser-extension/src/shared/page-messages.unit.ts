import { describe, expect, test } from 'vitest';
import { acceptPageMessage } from './page-messages';

const origin = 'https://app.test';
const win = { location: { origin } } as unknown as Window;
const tree = [{ id: 'a', name: 'App' }];
const treeUpdate = { source: 'qwik-devtools', type: 'COMPONENT_TREE_UPDATE', tree };

describe('page message gate', () => {
  test('ignores messages from other windows: an iframe window source returns null', () => {
    const other = {} as unknown as Window;

    expect(acceptPageMessage({ source: other, origin, data: treeUpdate }, win, null)).toBeNull();
  });

  test('ignores messages from other origins: origin https://evil.test returns null', () => {
    expect(
      acceptPageMessage({ source: win, origin: 'https://evil.test', data: treeUpdate }, win, null)
    ).toBeNull();
  });

  test('forwards a tree update from the page: a well-formed update becomes a panel message', () => {
    expect(acceptPageMessage({ source: win, origin, data: treeUpdate }, win, null)).toEqual({
      type: 'COMPONENT_TREE_UPDATE',
      payload: tree,
    });
  });

  // Known residual risk (D1): scripts on the page share the origin, so well-formed data passes.
  test('lets same-page well-formed data through: a forged render event is forwarded (D1)', () => {
    const event = { component: 'Fake', phase: 'csr', duration: 1, timestamp: 1 };

    expect(
      acceptPageMessage(
        { source: win, origin, data: { source: 'qwik-devtools', type: 'RENDER_EVENT', event } },
        win,
        null
      )
    ).toEqual({ type: 'RENDER_EVENT', payload: event });
  });

  test('drops malformed page data: a tree update with a numeric tree returns null', () => {
    expect(
      acceptPageMessage({ source: win, origin, data: { ...treeUpdate, tree: 42 } }, win, null)
    ).toBeNull();
  });

  describe('element picks', () => {
    const picked = { type: '__QWIK_DT_ELEMENT_PICKED', treeNodeId: 'vnode-5' };

    test('drops a pick without a trusted press: no pending pick returns null (D4)', () => {
      expect(acceptPageMessage({ source: win, origin, data: picked }, win, null)).toBeNull();
    });

    test('forwards a pick after a trusted press: the DOM identity comes from the pending pick (D4)', () => {
      expect(acceptPageMessage({ source: win, origin, data: picked }, win, { qId: 'q1' })).toEqual({
        type: 'ELEMENT_PICKED',
        payload: { qId: 'q1', treeNodeId: 'vnode-5' },
      });
    });

    test('drops a pick with a non-string node id: treeNodeId 7 returns null', () => {
      expect(
        acceptPageMessage({ source: win, origin, data: { ...picked, treeNodeId: 7 } }, win, {
          qId: 'q1',
        })
      ).toBeNull();
    });
  });
});
