import {
  $,
  Fragment,
  Slot,
  _fnSignal,
  _jsxSorted,
  component$,
  useSignal,
  useStore,
  useTask$,
  type JSXChildren,
  type JSXOutput,
} from '@qwik.dev/core';
import { vnode_fromJSX } from '@qwik.dev/core/testing';
import { describe, expect, it } from 'vitest';
import type { SignalImpl } from '../reactive-primitives/impl/signal-impl';
import {
  _hasStoreEffects,
  getOrCreateStore,
  getStoreHandler,
} from '../reactive-primitives/impl/store';
import type { WrappedSignalImpl } from '../reactive-primitives/impl/wrapped-signal-impl';
import { createSignal } from '../reactive-primitives/signal-api';
import { StoreFlags } from '../reactive-primitives/types';
import { QError, qError } from '../shared/error/error';
import type { QElement } from '../shared/types';
import { DeleteOperation, InsertOrMoveOperation } from '../shared/vnode/types/dom-vnode-operation';
import { VNodeFlags } from './types';
import {
  vnode_getFirstChild,
  vnode_getNode,
  vnode_setProp,
  type VNodeJournal,
} from './vnode-utils';
import { _flushJournal } from '../shared/cursor/cursor-flush';
import { markVNodeDirty } from '../shared/vnode/vnode-dirty';
import { ChoreBits } from '../shared/vnode/enums/chore-bits.enum';
import { NODE_DIFF_DATA_KEY } from '../shared/cursor/cursor-props';
import type { ElementVNode } from '../shared/vnode/element-vnode';
import type { VNode } from '../shared/vnode/vnode';
import { vnode_diff } from './vnode-diff';

describe('vNode-diff', () => {
  it('should find no difference', () => {
    const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_0">Hello</div>);
    expect(vNode).toMatchVDOM(<div>Hello</div>);
    expect(vnode_getNode(vNode!)!.ownerDocument!.body.innerHTML).toEqual('<div>Hello</div>');
    const journal: VNodeJournal = [];
    vnode_diff(container, journal, <div key="KA_0">Hello</div>, vParent, vParent, null);
    expect(journal.length).toEqual(0);
  });

  describe('text', () => {
    it('should update text', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_0">Hello</div>);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_0">World</div>, vParent, vParent, null);
      expect(vNode).toMatchVDOM(<div>World</div>);
      expect(journal).not.toEqual([]);
      expect((vnode_getNode(vNode) as Element).outerHTML).toEqual('<div>Hello</div>');
      _flushJournal(journal);
      expect((vnode_getNode(vNode) as Element).outerHTML).toEqual('<div>World</div>');
    });

    it('should add missing text node', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_0"></div>);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_0">Hello</div>, vParent, vParent, null);
      expect(vNode).toMatchVDOM(<div key="KA_0">Hello</div>);
      expect((vnode_getNode(vNode) as Element).outerHTML).toEqual('<div></div>');
      _flushJournal(journal);
      expect((vnode_getNode(vNode) as Element).outerHTML).toEqual('<div>Hello</div>');
    });

    it('should update and add missing text node', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_6">text</div>);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_6">Hello {'World'}</div>, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(<div key="KA_6">Hello {'World'}</div>);
    });

    it('should remove extra text nodes', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_6">text{'removeMe'}</div>);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_6">Hello</div>, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(<div key="KA_6">Hello</div>);
    });
    it('should remove all text nodes', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_6">text{'removeMe'}</div>);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_6"></div>, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(<div key="KA_6"></div>);
    });
    it('should treat undefined as no children', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_6">text{'removeMe'}</div>);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_6">{undefined}</div>, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(<div key="KA_6"></div>);
    });

    describe('2 empty texts', () => {
      it('should correctly diff 2 empty texts with element node', () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          _jsxSorted('div', null, null, ['', ''], 0, 'KA_0')
        );
        const emptyFragment = (vNode as ElementVNode).firstChild?.nextSibling;
        expect(emptyFragment).toBeDefined();
        const journal: VNodeJournal = [];
        vnode_diff(
          container,
          journal,
          _jsxSorted(
            'div',
            null,
            null,
            [_jsxSorted('div', null, null, 'Child 1', 0, null), ''],
            0,
            'KA_0'
          ),
          vParent,
          vParent,
          null
        );
        _flushJournal(journal);
        expect((vNode as ElementVNode).firstChild?.nextSibling === emptyFragment).toBeTruthy();
      });

      it('should correctly diff 2 empty texts with fragment node', () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          _jsxSorted('div', null, null, ['', ''], 0, 'KA_0')
        );
        const emptyFragment = (vNode as ElementVNode).firstChild?.nextSibling;
        expect(emptyFragment).toBeDefined();
        const journal: VNodeJournal = [];
        vnode_diff(
          container,
          journal,
          _jsxSorted(
            'div',
            null,
            null,
            [_jsxSorted(Fragment, null, null, 'Child 1', 0, null), ''],
            0,
            'KA_0'
          ),
          vParent,
          vParent,
          null
        );
        _flushJournal(journal);
        expect((vNode as ElementVNode).firstChild?.nextSibling === emptyFragment).toBeTruthy();
      });

      it('should correctly diff 2 empty texts with slot node', () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          _jsxSorted('div', null, null, ['', ''], 0, 'KA_0')
        );
        const emptyFragment = (vNode as ElementVNode).firstChild?.nextSibling;
        expect(emptyFragment).toBeDefined();
        const journal: VNodeJournal = [];
        vnode_diff(
          container,
          journal,
          _jsxSorted(
            'div',
            null,
            null,
            [_jsxSorted(Slot, null, null, null, 0, null), ''],
            0,
            'KA_0'
          ),
          vParent,
          vParent,
          null
        );
        _flushJournal(journal);
        expect((vNode as ElementVNode).firstChild?.nextSibling === emptyFragment).toBeTruthy();
      });
      it('should correctly diff 2 empty texts with component node', () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          _jsxSorted('div', null, null, ['', ''], 0, 'KA_0')
        );
        const emptyFragment = (vNode as ElementVNode).firstChild?.nextSibling;
        expect(emptyFragment).toBeDefined();
        const journal: VNodeJournal = [];
        const Cmp = component$(() => <div>Hello</div>);
        vnode_diff(
          container,
          journal,
          _jsxSorted(
            'div',
            null,
            null,
            [_jsxSorted(Cmp as JSXChildren, null, null, [], 0, null), ''],
            0,
            'KA_0'
          ),
          vParent,
          vParent,
          null
        );
        _flushJournal(journal);
        expect((vNode as ElementVNode).firstChild?.nextSibling === emptyFragment).toBeTruthy();
      });
    });
  });
  describe('element', () => {
    it('should do nothing on same', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        <test key="KA_0">
          <span key="KA_1"></span>
          <b key="KA_2"></b>
        </test>
      );
      const test = (
        <test key="KA_0">
          <span key="KA_1"></span>
          <b key="KA_2"></b>
        </test>
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      expect(vNode).toMatchVDOM(test);
      expect(journal.length).toEqual(0);
    });
    it('should add missing element', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<test key="KA_6"></test>);
      const test = (
        <test key="KA_6">
          <span class="B" about="ABOUT"></span>
        </test>
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });
    it('should remove extra text node', async () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        <test key="0">
          {'before'}
          <span />
          {'after'}
        </test>
      );
      const test = (
        <test key="0">
          <span></span>
        </test>
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
      await expect(container.document.querySelector('test')).toMatchDOM(test);
    });
    describe('keeping siblings in place', () => {
      const touchedNodes = (journal: VNodeJournal) =>
        journal.flatMap((op) =>
          op instanceof InsertOrMoveOperation || op instanceof DeleteOperation ? [op.target] : []
        );

      it('should not move later siblings when an earlier element becomes an empty text', async () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          <test key="KA_0">
            <p>Message</p>
            <iframe />
            <button />
          </test>
        );
        const test = (
          <test key="KA_0">
            {false}
            <iframe />
            <button />
          </test>
        );
        const iframe = container.document.querySelector('iframe')!;
        const button = container.document.querySelector('button')!;
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        expect(touchedNodes(journal)).not.toContain(iframe);
        expect(touchedNodes(journal)).not.toContain(button);
        _flushJournal(journal);
        expect(vNode).toMatchVDOM(
          <test>
            {''}
            <iframe />
            <button />
          </test>
        );
        expect(container.document.querySelector('iframe')).toBe(iframe);
        expect(container.document.querySelector('button')).toBe(button);
      });

      it('should not move later siblings when earlier elements are dropped', async () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          <test key="KA_0">
            <p>Message</p>
            <span>A</span>
            <iframe />
            <button />
          </test>
        );
        const test = (
          <test key="KA_0">
            <iframe />
            <button />
          </test>
        );
        const iframe = container.document.querySelector('iframe')!;
        const button = container.document.querySelector('button')!;
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        expect(touchedNodes(journal)).not.toContain(iframe);
        expect(touchedNodes(journal)).not.toContain(button);
        _flushJournal(journal);
        expect(vNode).toMatchVDOM(test);
        await expect(container.document.querySelector('test')).toMatchDOM(test);
      });

      it.each([false, true])('should move only the rotated element (keyed: %s)', async (keyed) => {
        const key = (value: string) => (keyed ? value : null);
        const original = (
          <test key="KA_0">
            <p key={key('p')}>Message</p>
            <iframe key={key('iframe')} />
            <button key={key('button')} />
          </test>
        );
        const rotated = (
          <test key="KA_0">
            <button key={key('button')} />
            <p key={key('p')}>Message</p>
            <iframe key={key('iframe')} />
          </test>
        );
        const { vNode, vParent, container } = vnode_fromJSX(original);
        const p = container.document.querySelector('p')!;
        const iframe = container.document.querySelector('iframe')!;
        const button = container.document.querySelector('button')!;

        const steps = [rotated, original];
        for (let i = 0; i < steps.length; i++) {
          const test = steps[i];
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          expect(touchedNodes(journal)).toEqual([button]);
          _flushJournal(journal);
          expect(vNode).toMatchVDOM(test);
          await expect(container.document.querySelector('test')).toMatchDOM(test);
          expect(container.document.querySelector('p')).toBe(p);
          expect(container.document.querySelector('iframe')).toBe(iframe);
          expect(container.document.querySelector('button')).toBe(button);
        }
      });

      const keyedList = (keys: string[]) => (
        <ul key="KA_0">
          {keys.map((key) => (
            <li key={key}>{key}</li>
          ))}
        </ul>
      );

      it('should reverse a keyed list and back keeping the same elements', async () => {
        const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        const { vNode, vParent, container } = vnode_fromJSX(keyedList(keys));
        const items = Array.from(container.document.querySelectorAll('li'));

        const steps = [[...keys].reverse(), keys];
        for (let i = 0; i < steps.length; i++) {
          const test = keyedList(steps[i]);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          const touched = touchedNodes(journal);
          expect(touched).toHaveLength(keys.length - 1);
          expect(new Set(touched).size).toBe(touched.length);
          _flushJournal(journal);
          expect(vNode).toMatchVDOM(test);
          await expect(container.document.querySelector('ul')).toMatchDOM(test);
          const reordered = container.document.querySelectorAll('li');
          for (let idx = 0; idx < keys.length; idx++) {
            expect(reordered[idx]).toBe(items[keys.indexOf(steps[i][idx])]);
          }
        }
      });

      it('should not rescan matched siblings when reversing a keyed list', () => {
        const keys = Array.from({ length: 200 }, (_, i) => String(i));
        const { vNode, vParent, container } = vnode_fromJSX(keyedList(keys));
        const vItems: VNode[] = [];
        for (let vItem = vnode_getFirstChild(vNode!); vItem; vItem = vItem.nextSibling as VNode) {
          vItems.push(vItem);
        }
        let nextSiblingReads = 0;
        for (let i = 0; i < vItems.length; i++) {
          let nextSibling = vItems[i].nextSibling;
          Object.defineProperty(vItems[i], 'nextSibling', {
            get: () => {
              nextSiblingReads++;
              return nextSibling;
            },
            set: (value) => {
              nextSibling = value;
            },
          });
        }

        vnode_diff(container, [], keyedList([...keys].reverse()), vParent, vParent, null);
        // Rescanning matched siblings reads about `keys.length ** 2 / 2` links.
        expect(nextSiblingReads).toBeLessThan(keys.length * 10);
      });

      it.each([
        [true, ['a', 'new', 'b', 'c'], 0],
        [true, ['c', 'new', 'a', 'b'], 1],
        [true, ['a', 'c', 'new', 'b'], 1],
        [false, ['a', 'new', 'b', 'c'], 0],
        [false, ['c', 'new', 'a', 'b'], 1],
        [false, ['a', 'c', 'new', 'b'], 1],
      ])(
        'should insert a new element once at its final place (keyed: %s, order: %j)',
        async (keyed, order, movedCount) => {
          const tags: Record<string, string> = { a: 'p', b: 'span', c: 'button', new: 'i' };
          const siblings = (names: string[]) => (
            <test key="KA_0">
              {names.map((name) => {
                const Tag = keyed ? 'li' : tags[name];
                return <Tag key={keyed ? name : null}>{name}</Tag>;
              })}
            </test>
          );
          const { vNode, vParent, container } = vnode_fromJSX(siblings(['a', 'b', 'c']));
          const elementsByName = () =>
            new Map(
              Array.from(container.document.querySelector('test')!.children, (element) => [
                element.textContent,
                element,
              ])
            );
          const original = elementsByName();

          const test = siblings(order);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vNode).toMatchVDOM(test);
          await expect(container.document.querySelector('test')).toMatchDOM(test);
          const updated = elementsByName();
          const touchedSiblings = touchedNodes(journal).filter((node) =>
            Array.from(updated.values()).includes(node as Element)
          );
          expect(touchedSiblings.filter((node) => node === updated.get('new'))).toHaveLength(1);
          expect(touchedSiblings).toHaveLength(movedCount + 1);
          for (const [name, element] of original) {
            expect(updated.get(name)).toBe(element);
          }
        }
      );

      it('should keep diffing after dropping a text node while matching out of order', async () => {
        const { vNode, vParent, container } = vnode_fromJSX(
          <test key="KA_0">
            <p key="a">a</p>
            {'text'}
            <p key="b">b</p>
          </test>
        );
        const test = (
          <test key="KA_0">
            <p key="b">b</p>
            <p key="a">a</p>
            <span />
            <i />
          </test>
        );
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        expect(vNode).toMatchVDOM(test);
        await expect(container.document.querySelector('test')).toMatchDOM(test);
      });
    });
  });

  describe('attributes', () => {
    it('should update attributes', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            about: 'foo',
            id: 'a',
            'q-e:click': () => null,
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          about: 'bar',
          id: 'b',
          onClick: () => null,
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should remove attributes - case 1', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            about: 'name',
            id: 'a',
            test: 'value',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          about: 'name',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should remove attributes - case 2', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            about: 'name',
            id: 'a',
            test: 'value',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          id: 'a',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should remove attributes - case 3', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            about: 'name',
            id: 'a',
            test: 'value',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          test: 'value',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should remove attributes - case 4', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            about: 'name',
            id: 'a',
            test: 'value',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted('span', {}, null, [], 0, null);
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should add attributes - case 1', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            about: 'name',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          about: 'name',
          id: 'a',
          test: 'value',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should add attributes - case 2', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            id: 'a',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          about: 'name',
          id: 'a',
          test: 'value',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should add attributes - case 3', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'span',
          {
            test: 'value',
          },
          null,
          [],
          0,
          null
        )
      );
      const test = _jsxSorted(
        'span',
        {
          about: 'name',
          id: 'a',
          test: 'value',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });

    it('should add attributes - case 4', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted('span', {}, null, [], 0, null)
      );
      const test = _jsxSorted(
        'span',
        {
          about: 'name',
          id: 'a',
          test: 'value',
        },
        null,
        [],
        0,
        null
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });
  });

  describe('keys', () => {
    it('should not reuse element because old has a key and new one does not', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'test',
          {},
          null,
          [_jsxSorted('b', { id: 'b1' }, null, 'old', 0, '1')],
          0,
          'KA_6'
        )
      );
      const test = _jsxSorted(
        'test',
        {},
        null,
        [_jsxSorted('b', { id: 'b1' }, null, 'new', 0, null)],
        0,
        'KA_6'
      );
      const bOriginal = container.document.querySelector('#b1')!;
      expect(bOriginal).toBeDefined();
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
      const bSecond = container.document.querySelector('b')!;
      expect(bSecond).toBeDefined();
      expect(bSecond).not.toBe(bOriginal);
    });
    it('should reuse elements if keys match', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'test',
          {},
          null,
          [
            _jsxSorted('b', { id: 'b1' }, null, '1', 0, '1'),
            _jsxSorted('b', { id: 'b2' }, null, '2', 0, '2'),
          ],
          0,
          'KA_6'
        )
      );
      const test = _jsxSorted(
        'test',
        {},
        null,
        [
          _jsxSorted('b', {}, null, 'before', 0, null),
          _jsxSorted('b', { id: 'b2' }, null, '2', 0, '2'),
          _jsxSorted('b', {}, null, '3', 0, '3'),
          _jsxSorted('b', {}, null, 'in', 0, null),
          _jsxSorted('b', { id: 'b1' }, null, '1', 0, '1'),
          _jsxSorted('b', {}, null, 'after', 0, null),
        ],
        0,
        'KA_6'
      );
      const selectB1 = () => container.document.querySelector('b#b1')!;
      const selectB2 = () => container.document.querySelector('b#b2')!;
      const b1 = selectB1();
      const b2 = selectB2();
      expect(b1).toBeDefined();
      expect(b2).toBeDefined();
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
      expect(b1).toBe(selectB1());
      expect(b2).toBe(selectB2());
    });

    it('should remove or add keyed nodes', () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted(
          'test',
          {},
          null,
          [_jsxSorted('b', {}, null, '1', 0, '1'), _jsxSorted('b', {}, null, '2', 0, null)],
          0,
          'KA_6'
        )
      );
      const test = _jsxSorted(
        'test',
        {},
        null,
        [_jsxSorted('b', {}, null, '2', 0, null), _jsxSorted('b', {}, null, '2', 0, '2')],
        0,
        'KA_6'
      );
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
    });
  });
  describe('fragments', () => {
    it('should not rerender signal wrapper fragment', async () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted('div', {}, null, [_jsxSorted(Fragment, {}, null, ['1'], 0, null)], 0, null)
      );
      const test = _jsxSorted('div', {}, null, [_fnSignal(() => '2', [], '() => "2"')], 0, null);
      const expected = _jsxSorted(
        'div',
        {},
        null,
        [_jsxSorted(Fragment, {}, null, ['2'], 0, null)],
        0,
        null
      );

      const signalFragment = vnode_getFirstChild(vNode!);
      expect(signalFragment).toBeDefined();

      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(expected);
      expect(signalFragment).toBe(vnode_getFirstChild(vNode!));
    });

    it('should not rerender promise wrapper fragment', async () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted('div', {}, null, [_jsxSorted(Fragment, {}, null, ['1'], 0, null)], 0, null)
      );
      const test = _jsxSorted('div', {}, null, [Promise.resolve('2')], 0, null);
      const expected = _jsxSorted(
        'div',
        {},
        null,
        [_jsxSorted(Fragment, {}, null, ['2'], 0, null)],
        0,
        null
      );

      const promiseFragment = vnode_getFirstChild(vNode!);
      expect(promiseFragment).toBeDefined();

      const journal: VNodeJournal = [];
      await vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(expected);
      expect(promiseFragment).toBe(vnode_getFirstChild(vNode!));
    });

    it('should rerender fragment if no key', async () => {
      const { vNode, vParent, container } = vnode_fromJSX(
        _jsxSorted('div', {}, null, [_jsxSorted(Fragment, {}, null, ['1'], 0, null)], 0, null)
      );
      const test = _jsxSorted(
        'div',
        {},
        null,
        [_jsxSorted(Fragment, {}, null, ['2'], 0, null)],
        0,
        null
      );

      const fragment = vnode_getFirstChild(vNode!);
      expect(fragment).toBeDefined();

      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vNode).toMatchVDOM(test);
      expect(fragment).not.toBe(vnode_getFirstChild(vNode!));
    });

    it('should render fragment if only text was available', async () => {
      const { vParent, container } = vnode_fromJSX('1');
      const test = Promise.resolve('2') as unknown as JSXOutput; //_jsxSorted(Fragment, {}, null, ['1'], 0, null);

      const journal: VNodeJournal = [];
      await vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);
      expect(vParent).toMatchVDOM(
        <body>
          <Fragment>2</Fragment>
        </body>
      );
    });
  });
  describe('attributes', () => {
    describe('const props', () => {
      it('should set attributes', async () => {
        const { vParent, container } = vnode_fromJSX(<Fragment></Fragment>);
        const test = _jsxSorted('span', {}, { class: 'abcd', id: 'b' }, null, 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        const firstChildNode = vnode_getNode(firstChild) as Element;
        await expect(firstChildNode).toMatchDOM(test);
      });

      // todo: add more tests for const props
    });

    describe('var props', () => {
      it('should set attributes', () => {
        const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
        const test = _jsxSorted(
          'span',
          {
            id: 'a',
            class: 'test',
          },
          null,
          [],
          0,
          null
        );
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
      });

      it('should remove attributes', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted(
            'span',
            {
              id: 'a',
              class: 'test',
            },
            null,
            [],
            0,
            null
          )
        );
        const test = _jsxSorted('span', {}, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
      });

      it('should update attributes', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted(
            'span',
            {
              id: 'a',
              class: 'test',
            },
            null,
            [],
            0,
            null
          )
        );
        const test = _jsxSorted(
          'span',
          {
            id: 'b',
            class: 'updated',
          },
          null,
          [],
          0,
          null
        );
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
      });

      it('should skip props starting with handler prefix (colon)', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { 'q-e:click': () => null }, null, [], 0, null)
        );
        const test = _jsxSorted(
          'span',
          {
            'q-e:click': () => null,
            id: 'a',
          },
          null,
          [],
          0,
          null
        );
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        expect(vnode_getFirstChild(vParent)).toMatchVDOM(<span id="a"></span>);
      });

      it('should skip props starting with q prefix (q:)', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { 'q:id': 'abcd' }, null, [], 0, null)
        );
        const test = _jsxSorted(
          'span',
          {
            'q:id': 'abcd',
            id: 'a',
          },
          null,
          [],
          0,
          null
        );
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        expect(vnode_getFirstChild(vParent)).toMatchVDOM(<span id="a"></span>);
      });

      it('should not add _qDispatch for removed html event attribute', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'a', 'q-e:click': 'abcd' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'a' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).not.toBeDefined();
      });

      it('should add _qDispatch for existing html event attribute', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'a', 'q-e:click': 'abcd' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'a', 'q-e:click': $(() => {}) }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).toBeDefined();
      });

      it('should add _qDispatch for new jsx event attribute', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'a' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'a', 'q-e:click': () => null }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).toBeDefined();
      });

      it('should add _qDispatch for existing html event attribute and new jsx event attribute', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'a', 'q-e:click': 'abcd' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'a', 'q-e:click': () => null }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).toBeDefined();
      });

      it('should change to alphabetically later attribute', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'aaa' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { name: 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
      });

      it('should change to alphabetically later attribute and add a new one', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'aaa' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { name: 'bbb', title: 'ccc' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
      });

      it('should change to alphabetically later attribute and add a remove one', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { id: 'aaa', title: 'ccc' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { name: 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
      });

      it('should change to alphabetically earlier attribute', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { name: 'aaa' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
      });

      it('should change to alphabetically earlier attribute and add a new one', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { name: 'aaa' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'bbb', title: 'ccc' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
      });

      it('should change to alphabetically earlier attribute and remove a new one', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { name: 'aaa', title: 'ccc' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { id: 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
      });

      it('should change to alphabetically later event attribute and add _qDispatch', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { onDblClick$: 'aaa' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { 'q-e:click': 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).toBeDefined();
      });

      it('should change to alphabetically earlier event attribute and add _qDispatch', () => {
        const { vParent, container } = vnode_fromJSX(
          _jsxSorted('span', { 'q-e:click': 'aaa' }, null, [], 0, null)
        );
        const test = _jsxSorted('span', { 'q-e:dblclick': 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(test);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).toBeDefined();
      });

      it('should add event scope to element add _qDispatch', () => {
        const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
        const test = _jsxSorted('span', { 'q-w:click': 'bbb' }, null, [], 0, null);
        const journal: VNodeJournal = [];
        vnode_diff(container, journal, test, vParent, vParent, null);
        _flushJournal(journal);
        const firstChild = vnode_getFirstChild(vParent);
        expect(firstChild).toMatchVDOM(<span q-w:click></span>);
        const element = vnode_getNode(firstChild) as QElement;
        expect(element._qDispatch).toBeDefined();
      });

      describe('ref', () => {
        it('should handle ref signal attribute', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const signal = createSignal();
          const test = _jsxSorted('span', { ref: signal }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span></span>);
          expect(signal.value).toBe(vnode_getNode(firstChild));
        });

        it('should handle ref function attribute', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          (globalThis as any).node = undefined;
          const test = _jsxSorted(
            'span',
            { ref: (element: Element) => ((globalThis as any).node = element) },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          const [refCall] = _flushJournal(journal)!;
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span></span>);
          expect((globalThis as any).node).toBeUndefined();
          refCall.ref(refCall.target.node);
          expect((globalThis as any).node).toBe(vnode_getNode(firstChild));
          (globalThis as any).node = undefined;
        });

        it('should handle null ref value attribute', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const test = _jsxSorted('span', { ref: null }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span></span>);
        });

        it('should throw error for invalid ref attribute', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const test = _jsxSorted('span', { ref: 'abc' }, null, [], 0, null);
          expect(() => {
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test, vParent, vParent, null);
          }).toThrowError(qError(QError.invalidRefValue, [null]));
        });
      });

      describe('signal', () => {
        it('should handle signal attribute', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const signal = createSignal('test');
          const test = _jsxSorted('span', { class: signal }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span class="test"></span>);
        });

        describe('cleanup', () => {
          it('should cleanup effects when signal attribute is replaced with non-signal', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const signal = createSignal('initial') as SignalImpl;
            const test1 = _jsxSorted('span', { class: signal }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="initial"></span>);

            // Verify signal has effects registered
            expect(signal.$effects$).toBeDefined();
            expect(signal.$effects$!.size).toBeGreaterThan(0);

            // Replace signal with regular string value
            const test2 = _jsxSorted('span', { class: 'static' }, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span class="static"></span>);

            // Verify effects have been cleaned up
            expect(signal.$effects$!.size).toBe(0);
          });

          it('should cleanup effects when signal attribute is replaced with another signal', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const signal1 = createSignal('first') as SignalImpl;
            const test1 = _jsxSorted('span', { class: signal1 }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="first"></span>);

            // Verify first signal has effects registered
            expect(signal1.$effects$).toBeDefined();
            expect(signal1.$effects$!.size).toBeGreaterThan(0);

            // Replace with another signal
            const signal2 = createSignal('second') as SignalImpl;
            const test2 = _jsxSorted('span', { class: signal2 }, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span class="second"></span>);

            // Verify first signal's effects have been cleaned up
            expect(signal1.$effects$!.size).toBe(0);
            // Verify second signal has effects registered
            expect(signal2.$effects$).toBeDefined();
            expect(signal2.$effects$!.size).toBeGreaterThan(0);
          });

          it('should cleanup effects when attribute is removed', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const signal = createSignal('test') as SignalImpl;
            const test1 = _jsxSorted('span', { class: signal }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="test"></span>);

            // Verify signal has effects registered
            expect(signal.$effects$).toBeDefined();
            expect(signal.$effects$!.size).toBeGreaterThan(0);

            // Remove the attribute entirely
            const test2 = _jsxSorted('span', {}, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span></span>);

            // Verify effects have been cleaned up
            expect(signal.$effects$!.size).toBe(0);
          });
        });

        describe('wrapped cleanup', () => {
          it('should cleanup effects when wrapped signal attribute is replaced with non-signal', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const inner = createSignal('initial') as SignalImpl;
            const fn = () => inner.value;
            const wrapped1 = _fnSignal(fn, [], '() => inner.value') as WrappedSignalImpl<any>;
            const test1 = _jsxSorted('span', { class: wrapped1 }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="initial"></span>);

            // Verify inner signal has effects registered via wrapped signal
            expect(inner.$effects$).toBeDefined();
            expect(inner.$effects$!.size).toBeGreaterThan(0);
            // Verify wrapped signal has effects registered
            expect(wrapped1.$effects$).toBeDefined();
            expect(wrapped1.$effects$!.size).toBeGreaterThan(0);

            // Replace wrapped signal with regular string value
            const test2 = _jsxSorted('span', { class: 'static' }, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span class="static"></span>);

            // Verify inner signal's effects have been cleaned up
            expect(inner.$effects$!.size).toBe(0);
            // Verify wrapped signal's effects have been cleaned up
            expect(wrapped1.$effects$!.size).toBe(0);
          });

          it('should cleanup effects when wrapped signal attribute is replaced with another wrapped signal', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const inner1 = createSignal('first') as SignalImpl;
            const fn1 = () => inner1.value;
            const wrapped1 = _fnSignal(fn1, [], '() => inner1.value') as WrappedSignalImpl<any>;
            const test1 = _jsxSorted('span', { class: wrapped1 }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="first"></span>);

            // Verify first inner signal has effects registered
            expect(inner1.$effects$).toBeDefined();
            expect(inner1.$effects$!.size).toBeGreaterThan(0);
            // Verify first wrapped signal has effects registered
            expect(wrapped1.$effects$).toBeDefined();
            expect(wrapped1.$effects$!.size).toBeGreaterThan(0);

            // Replace with another wrapped signal using a different inner signal
            const inner2 = createSignal('second') as SignalImpl;
            const fn2 = () => inner2.value;
            const wrapped2 = _fnSignal(fn2, [], '() => inner2.value') as WrappedSignalImpl<any>;
            const test2 = _jsxSorted('span', { class: wrapped2 }, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span class="second"></span>);

            // Verify first inner signal's effects have been cleaned up
            expect(inner1.$effects$!.size).toBe(0);
            // Verify first wrapped signal's effects have been cleaned up
            expect(wrapped1.$effects$!.size).toBe(0);
            // Verify second inner signal has effects registered
            expect(inner2.$effects$).toBeDefined();
            expect(inner2.$effects$!.size).toBeGreaterThan(0);
            // Verify second wrapped signal has effects registered
            expect(wrapped2.$effects$).toBeDefined();
            expect(wrapped2.$effects$!.size).toBeGreaterThan(0);
          });

          it('should cleanup effects when wrapped signal attribute is removed', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const inner = createSignal('test') as SignalImpl;
            const fn = () => inner.value;
            const wrapped = _fnSignal(fn, [], '() => inner.value') as WrappedSignalImpl<any>;
            const test1 = _jsxSorted('span', { class: wrapped }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="test"></span>);

            // Verify inner signal has effects registered
            expect(inner.$effects$).toBeDefined();
            expect(inner.$effects$!.size).toBeGreaterThan(0);
            // Verify wrapped signal has effects registered
            expect(wrapped.$effects$).toBeDefined();
            expect(wrapped.$effects$!.size).toBeGreaterThan(0);

            // Remove the attribute entirely
            const test2 = _jsxSorted('span', {}, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span></span>);

            // Verify effects have been cleaned up
            expect(inner.$effects$!.size).toBe(0);
            expect(wrapped.$effects$!.size).toBe(0);
          });
        });

        describe('store wrapped cleanup', () => {
          it('should cleanup effects when store wrapped attribute is replaced with non-signal', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const store = getOrCreateStore({ cls: 'initial' }, StoreFlags.RECURSIVE, container);
            const fn = () => store.cls;
            const wrapped1 = _fnSignal(fn, [], '() => store.cls') as WrappedSignalImpl<any>;
            const test1 = _jsxSorted('span', { class: wrapped1 }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="initial"></span>);

            // Verify store has effects registered for the property via wrapped signal
            expect(_hasStoreEffects(store as any, 'cls')).toBe(true);
            // Verify wrapped signal has effects registered
            expect(wrapped1.$effects$).toBeDefined();
            expect(wrapped1.$effects$!.size).toBeGreaterThan(0);

            // Replace wrapped signal with regular string value
            const test2 = _jsxSorted('span', { class: 'static' }, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span class="static"></span>);

            // Verify store's effects have been cleaned up
            expect(_hasStoreEffects(store, 'cls')).toBe(false);
            // Verify wrapped signal's effects have been cleaned up
            expect(wrapped1.$effects$!.size).toBe(0);
          });

          it('should cleanup effects when store wrapped attribute is replaced with another store wrapped attribute', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const store1 = getOrCreateStore({ cls: 'first' }, StoreFlags.RECURSIVE, container);
            const fn1 = () => store1.cls;
            const wrapped1 = _fnSignal(fn1, [], '() => store1.cls') as WrappedSignalImpl<any>;
            const test1 = _jsxSorted('span', { class: wrapped1 }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="first"></span>);

            // Verify first store has effects registered and wrapped has effects
            expect(_hasStoreEffects(store1 as any, 'cls')).toBe(true);
            expect(wrapped1.$effects$).toBeDefined();
            expect(wrapped1.$effects$!.size).toBeGreaterThan(0);

            // Replace with another wrapped signal using a different store
            const store2 = getOrCreateStore({ cls: 'second' }, StoreFlags.RECURSIVE, container);
            const fn2 = () => store2.cls;
            const wrapped2 = _fnSignal(fn2, [], '() => store2.cls') as WrappedSignalImpl<any>;
            const test2 = _jsxSorted('span', { class: wrapped2 }, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span class="second"></span>);

            // Verify first store/ wrapped effects have been cleaned up
            expect(_hasStoreEffects(store1 as any, 'cls')).toBe(false);
            expect(wrapped1.$effects$!.size).toBe(0);
            // Verify second store/ wrapped have effects registered
            expect(_hasStoreEffects(store2 as any, 'cls')).toBe(true);
            expect(wrapped2.$effects$).toBeDefined();
            expect(wrapped2.$effects$!.size).toBeGreaterThan(0);
          });

          it('should cleanup effects when store wrapped attribute is removed', () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
            const store = getOrCreateStore({ cls: 'test' }, StoreFlags.RECURSIVE, container);
            const fn = () => store.cls;
            const wrapped = _fnSignal(fn, [], '() => store.cls') as WrappedSignalImpl<any>;
            const test1 = _jsxSorted('span', { class: wrapped }, null, [], 0, null);
            const journal: VNodeJournal = [];
            vnode_diff(container, journal, test1, vParent, vParent, null);
            _flushJournal(journal);
            const firstChild = vnode_getFirstChild(vParent);
            expect(firstChild).toMatchVDOM(<span class="test"></span>);

            // Verify store and wrapped have effects registered
            expect(_hasStoreEffects(store as any, 'cls')).toBe(true);
            expect(wrapped.$effects$).toBeDefined();
            expect(wrapped.$effects$!.size).toBeGreaterThan(0);

            // Remove the attribute entirely
            const test2 = _jsxSorted('span', {}, null, [], 0, null);
            const journal2: VNodeJournal = [];
            vnode_diff(container, journal2, test2, vParent, vParent, null);
            _flushJournal(journal2);
            expect(firstChild).toMatchVDOM(<span></span>);

            // Verify effects have been cleaned up
            expect(_hasStoreEffects(store as any, 'cls')).toBe(false);
            expect(wrapped.$effects$!.size).toBe(0);
          });
        });

        describe('component props differ subscriptions', () => {
          it('should not create duplicate subscription for wrapped signal prop when props differ', async () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('div', {}, null, [], 0, null));

            const inner = createSignal('cls') as SignalImpl<string>;
            const fn = () => inner.value;
            const wrapped = _fnSignal(fn, [], '() => inner.value') as WrappedSignalImpl<any>;

            const Child = component$((props: any) => {
              return <span class={props.cls.value}></span>;
            });

            // Initial render with wrapped signal prop
            const test1 = _jsxSorted(
              Child as unknown as any,
              null,
              { cls: wrapped, foo: 1 } as any,
              null,
              3,
              null
            ) as any;
            const journal: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test1);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal);
            await container.$renderPromise$;

            // Ensure one subscription exists for both wrapped and inner
            expect(wrapped.$effects$).toBeDefined();
            const wrappedEffectsAfterFirst = wrapped.$effects$!.size;
            expect(wrappedEffectsAfterFirst).toBeGreaterThan(0);
            expect(inner.$effects$).toBeDefined();
            const innerEffectsAfterFirst = inner.$effects$!.size;
            expect(innerEffectsAfterFirst).toBeGreaterThan(0);

            // Update unrelated prop to trigger propsDiffer without touching wrapped signal prop
            const test2 = _jsxSorted(
              Child as unknown as any,
              null,
              { cls: wrapped, foo: 2 } as any,
              null,
              3,
              null
            ) as any;
            const journal2: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test2);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal2);
            await container.$renderPromise$;

            // The number of effects should not increase (no duplicate subscriptions)
            expect(wrapped.$effects$!.size).toBe(wrappedEffectsAfterFirst);
            expect(inner.$effects$!.size).toBe(innerEffectsAfterFirst);
          });

          it('should not rerender component when wrapped signal props are equivalent', async () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('div', {}, null, [], 0, null));

            const inner = createSignal('cls') as SignalImpl<string>;
            const fn = () => inner.value;
            const wrapped1 = _fnSignal(fn, [], '() => inner.value') as WrappedSignalImpl<any>;
            const wrapped2 = _fnSignal(fn, [], '() => inner.value') as WrappedSignalImpl<any>;
            (globalThis as any).childRenderCount = 0;

            const Child = component$((props: any) => {
              (globalThis as any).childRenderCount++;
              return <span>{props.cls}</span>;
            });

            const test1 = _jsxSorted(
              Child as unknown as any,
              null,
              { cls: wrapped1 } as any,
              null,
              3,
              null
            ) as any;
            const journal: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test1);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal);
            await container.$renderPromise$;

            expect((globalThis as any).childRenderCount).toBe(1);
            expect(wrapped1.$effects$).toBeDefined();
            expect(wrapped1.$effects$!.size).toBeGreaterThan(0);

            const test2 = _jsxSorted(
              Child as unknown as any,
              null,
              { cls: wrapped2 } as any,
              null,
              3,
              null
            ) as any;
            const journal2: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test2);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal2);
            await container.$renderPromise$;

            expect((globalThis as any).childRenderCount).toBe(1);
            expect(wrapped2.$effects$).toBeUndefined();

            delete (globalThis as any).childRenderCount;
          });

          it('should not rerender component when class arrays are equivalent', async () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('div', {}, null, [], 0, null));
            (globalThis as any).classPropRenderCount = 0;

            const Child = component$((props: any) => {
              (globalThis as any).classPropRenderCount++;
              return <span class={props.class}></span>;
            });

            const test1 = _jsxSorted(
              Child as unknown as any,
              null,
              { class: ['test', 'active'] } as any,
              null,
              3,
              null
            ) as any;
            const journal: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test1);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal);
            await container.$renderPromise$;

            expect((globalThis as any).classPropRenderCount).toBe(1);

            const test2 = _jsxSorted(
              Child as unknown as any,
              null,
              { class: ['test', 'active'] } as any,
              null,
              3,
              null
            ) as any;
            const journal2: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test2);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal2);
            await container.$renderPromise$;

            expect((globalThis as any).classPropRenderCount).toBe(1);

            delete (globalThis as any).classPropRenderCount;
          });

          it('should not rerender component when style values are equivalent', async () => {
            const { vParent, container } = vnode_fromJSX(_jsxSorted('div', {}, null, [], 0, null));
            (globalThis as any).stylePropRenderCount = 0;

            const Child = component$((props: any) => {
              (globalThis as any).stylePropRenderCount++;
              return <span style={props.style}></span>;
            });

            const test1 = _jsxSorted(
              Child as unknown as any,
              null,
              { style: { color: 'red', width: 10 } } as any,
              null,
              3,
              null
            ) as any;
            const journal: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test1);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal);
            await container.$renderPromise$;

            expect((globalThis as any).stylePropRenderCount).toBe(1);

            const test2 = _jsxSorted(
              Child as unknown as any,
              null,
              { style: 'color:red;width:10px' } as any,
              null,
              3,
              null
            ) as any;
            const journal2: VNodeJournal = [];
            vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test2);
            markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
            _flushJournal(journal2);
            await container.$renderPromise$;

            expect((globalThis as any).stylePropRenderCount).toBe(1);

            delete (globalThis as any).stylePropRenderCount;
          });
        });
      });

      describe('edge cases and complex scenarios', () => {
        it('should handle empty source to multiple attributes', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const test = _jsxSorted(
            'span',
            { about: 'a', class: 'test', id: 'b', title: 't' },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle multiple attributes to empty', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted(
              'span',
              { about: 'a', class: 'test', id: 'b', title: 't' },
              null,
              [],
              0,
              null
            )
          );
          const test = _jsxSorted('span', {}, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle removing first and last attributes while keeping middle', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted(
              'span',
              { about: 'a', class: 'test', id: 'b', title: 't' },
              null,
              [],
              0,
              null
            )
          );
          const test = _jsxSorted('span', { class: 'test', id: 'b' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle adding first and last attributes while keeping middle', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { class: 'test', id: 'b' }, null, [], 0, null)
          );
          const test = _jsxSorted(
            'span',
            { about: 'a', class: 'test', id: 'b', title: 't' },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle interleaved add/remove/update operations', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { about: 'old', class: 'old', name: 'remove' }, null, [], 0, null)
          );
          const test = _jsxSorted(
            'span',
            { about: 'new', id: 'add', title: 'add2' },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle multiple consecutive removals at beginning', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { a: '1', b: '2', c: '3', z: '26' }, null, [], 0, null)
          );
          const test = _jsxSorted('span', { z: '26' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle multiple consecutive additions at beginning', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { z: '26' }, null, [], 0, null)
          );
          const test = _jsxSorted('span', { a: '1', b: '2', c: '3', z: '26' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle alternating src and dst keys', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { b: '2', d: '4', f: '6' }, null, [], 0, null)
          );
          const test = _jsxSorted('span', { a: '1', c: '3', e: '5' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle mixed normal attrs and events without special prefixes', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted(
              'span',
              { about: 'a', class: 'old', 'q-e:click': () => null },
              null,
              [],
              0,
              null
            )
          );
          const test = _jsxSorted(
            'span',
            { class: 'new', id: 'b', 'q-e:mouseover': () => null },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span class="new" id="b"></span>);
          const element = vnode_getNode(firstChild) as QElement;
          expect(element._qDispatch).toBeDefined();
        });

        it('should handle multiple HTML event attributes being removed', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted(
              'span',
              { 'q-e:click': 'a', 'q-e:focus': 'b', 'q-e:mouseover': 'c', id: 'test' },
              null,
              [],
              0,
              null
            )
          );
          const test = _jsxSorted('span', { id: 'test' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(test);
          const element = vnode_getNode(firstChild) as QElement;
          expect(element._qDispatch).not.toBeDefined();
        });

        it('should handle replacing HTML events with JSX events', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { 'q-e:click': 'a', 'q-e:mouseover': 'b' }, null, [], 0, null)
          );
          const test = _jsxSorted(
            'span',
            { 'q-e:click': () => null, 'q-e:mouseover': () => null },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          const element = vnode_getNode(firstChild) as QElement;
          expect(element._qDispatch).toBeDefined();
        });

        it('should handle all attributes being updated to different values', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { a: '1', b: '2', c: '3' }, null, [], 0, null)
          );
          const test = _jsxSorted('span', { a: '10', b: '20', c: '30' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle attributes with same values (no updates)', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', { a: '1', b: '2', c: '3' }, null, [], 0, null)
          );
          const test = _jsxSorted('span', { a: '1', b: '2', c: '3' }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          // Journal should be empty since no changes were made
          expect(journal.length).toEqual(0);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });

        it('should handle single attribute changes in various positions', () => {
          // Change first
          const { vParent: vParent1, container: container1 } = vnode_fromJSX(
            _jsxSorted('span', { a: '1', b: '2', c: '3' }, null, [], 0, null)
          );
          const test1 = _jsxSorted('span', { a: 'NEW', b: '2', c: '3' }, null, [], 0, null);
          const journal1: VNodeJournal = [];
          vnode_diff(container1, journal1, test1, vParent1, vParent1, null);
          _flushJournal(journal1);
          expect(vnode_getFirstChild(vParent1)).toMatchVDOM(test1);

          // Change middle
          const { vParent: vParent2, container: container2 } = vnode_fromJSX(
            _jsxSorted('span', { a: '1', b: '2', c: '3' }, null, [], 0, null)
          );
          const test2 = _jsxSorted('span', { a: '1', b: 'NEW', c: '3' }, null, [], 0, null);
          const journal2: VNodeJournal = [];
          vnode_diff(container2, journal2, test2, vParent2, vParent2, null);
          _flushJournal(journal2);
          expect(vnode_getFirstChild(vParent2)).toMatchVDOM(test2);

          // Change last
          const { vParent: vParent3, container: container3 } = vnode_fromJSX(
            _jsxSorted('span', { a: '1', b: '2', c: '3' }, null, [], 0, null)
          );
          const test3 = _jsxSorted('span', { a: '1', b: '2', c: 'NEW' }, null, [], 0, null);
          const journal3: VNodeJournal = [];
          vnode_diff(container3, journal3, test3, vParent3, vParent3, null);
          _flushJournal(journal3);
          expect(vnode_getFirstChild(vParent3)).toMatchVDOM(test3);
        });

        it('should handle scoped events with different scopes', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const test = _jsxSorted(
            'span',
            { 'q-d:click': () => null, 'q-w:scroll': () => null },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span q-d:click q-w:scroll></span>);
          const element = vnode_getNode(firstChild) as QElement;
          expect(element._qDispatch).toBeDefined();
        });

        it('should handle complex mix: add/remove/update/keep', () => {
          const { vParent, container } = vnode_fromJSX(
            _jsxSorted(
              'span',
              {
                about: 'remove',
                class: 'update-old',
                id: 'keep',
                name: 'also-remove',
              },
              null,
              [],
              0,
              null
            )
          );
          const test = _jsxSorted(
            'span',
            {
              class: 'update-new',
              id: 'keep',
              'q-e:click': () => null,
              title: 'add',
            },
            null,
            [],
            0,
            null
          );
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span class="update-new" id="keep" title="add"></span>);
          const element = vnode_getNode(firstChild) as QElement;
          expect(element._qDispatch).toBeDefined();
        });

        it('should handle updating signal attribute values', () => {
          const { vParent, container } = vnode_fromJSX(_jsxSorted('span', {}, null, [], 0, null));
          const signal1 = createSignal('value1');
          const test1 = _jsxSorted('span', { class: signal1 }, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test1, vParent, vParent, null);
          _flushJournal(journal);
          const firstChild = vnode_getFirstChild(vParent);
          expect(firstChild).toMatchVDOM(<span class="value1"></span>);

          // Update with different signal
          const signal2 = createSignal('value2');
          const test2 = _jsxSorted('span', { class: signal2 }, null, [], 0, null);
          const journal2: VNodeJournal = [];
          vnode_diff(container, journal2, test2, vParent, vParent, null);
          _flushJournal(journal2);
          expect(firstChild).toMatchVDOM(<span class="value2"></span>);
        });

        it('should handle very long attribute list', () => {
          const manyAttrs: Record<string, string> = {};
          const manyAttrsUpdated: Record<string, string> = {};
          for (let i = 0; i < 50; i++) {
            const key = `attr${String(i).padStart(3, '0')}`;
            manyAttrs[key] = `value${i}`;
            manyAttrsUpdated[key] = `updated${i}`;
          }

          const { vParent, container } = vnode_fromJSX(
            _jsxSorted('span', manyAttrs, null, [], 0, null)
          );
          const test = _jsxSorted('span', manyAttrsUpdated, null, [], 0, null);
          const journal: VNodeJournal = [];
          vnode_diff(container, journal, test, vParent, vParent, null);
          _flushJournal(journal);
          expect(vnode_getFirstChild(vParent)).toMatchVDOM(test);
        });
      });
    });
  });

  describe('deleted parent', () => {
    it('should ignore diff when parent is deleted', () => {
      const { vNode, vParent, container } = vnode_fromJSX(<div key="KA_0">Hello</div>);

      vParent.flags |= VNodeFlags.Deleted;

      const journal: VNodeJournal = [];
      vnode_diff(container, journal, <div key="KA_0">World</div>, vParent, vParent, null);

      expect(journal.length).toEqual(0);

      expect((vnode_getNode(vNode) as Element).outerHTML).toEqual('<div>Hello</div>');
    });
  });

  describe('cleanup - clearAllEffects', () => {
    it('should call clearAllEffects for VNode elements', () => {
      const { vParent, container } = vnode_fromJSX(<div key="KA_0">Hello</div>);

      const signal = createSignal('test') as SignalImpl;
      const test = _jsxSorted('div', { class: signal }, null, [], 0, 'KA_0');
      const journal: VNodeJournal = [];
      vnode_diff(container, journal, test, vParent, vParent, null);
      _flushJournal(journal);

      expect(signal.$effects$).toBeDefined();
      expect(signal.$effects$!.size).toBeGreaterThan(0);

      const journal2: VNodeJournal = [];
      vnode_diff(
        container,
        journal2,
        _jsxSorted('div', {}, null, [], 0, 'KA_0'),
        vParent,
        vParent,
        null
      );
      _flushJournal(journal2);

      expect(signal.$effects$!.size).toBe(0);
    });

    it('should call clearAllEffects for VirtualVNode components', async () => {
      const { vParent, container } = vnode_fromJSX(<Fragment></Fragment>);

      const signal = createSignal('initial') as SignalImpl;

      const Child = component$((props: any) => {
        return <span>{props.value}</span>;
      });

      const test1 = _jsxSorted(Child, null, { value: signal }, null, 3, null) as JSXChildren;
      const journal: VNodeJournal = [];
      vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test1);
      markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
      _flushJournal(journal);
      await container.$renderPromise$;

      expect(signal.$effects$).toBeDefined();
      expect(signal.$effects$!.size).toBeGreaterThan(0);

      const journal2: VNodeJournal = [];
      await vnode_diff(container, journal2, <Fragment></Fragment>, vParent, vParent, null);
      _flushJournal(journal2);
      await container.$renderPromise$;

      expect(signal.$effects$!.size).toBe(0);
    });

    it('should call clearAllEffects for SignalImpl objects in ELEMENT_SEQ', async () => {
      const { vParent, container } = vnode_fromJSX(<Fragment></Fragment>);

      (globalThis as any).innerSignal = undefined;

      const Child = component$(() => {
        (globalThis as any).innerSignal = useSignal('inner');
        return <span>{(globalThis as any).innerSignal.value}</span>;
      });

      const test = _jsxSorted(Child as unknown as any, null, null, null, 3, null) as any;
      const journal: VNodeJournal = [];

      vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test);
      markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
      await container.$renderPromise$;
      _flushJournal(journal);

      expect((globalThis as any).innerSignal.$effects$).toBeDefined();
      expect((globalThis as any).innerSignal.$effects$!.size).toBeGreaterThan(0);

      const journal2: VNodeJournal = [];
      await vnode_diff(container, journal2, <Fragment></Fragment>, vParent, vParent, null);
      await container.$renderPromise$;
      _flushJournal(journal2);

      expect((globalThis as any).innerSignal.$effects$.size).toBe(0);
    });

    it('should call clearAllEffects for Store objects in ELEMENT_SEQ', async () => {
      const { vParent, container } = vnode_fromJSX(<Fragment></Fragment>);

      (globalThis as any).store = undefined;

      const Child = component$(() => {
        (globalThis as any).store = useStore({ count: 10 });
        return <span>Count: {(globalThis as any).store.count}</span>;
      });

      const test = _jsxSorted(Child as unknown as any, null, null, null, 3, null) as any;
      const journal: VNodeJournal = [];
      vnode_setProp(vParent, NODE_DIFF_DATA_KEY, test);
      markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
      await container.$renderPromise$;
      _flushJournal(journal);

      const store = getStoreHandler((globalThis as any).store);

      expect(store!.$effects$?.size).toBeGreaterThan(0);

      const journal2: VNodeJournal = [];
      await vnode_diff(container, journal2, <Fragment></Fragment>, vParent, vParent, null);
      _flushJournal(journal2);
      await container.$renderPromise$;
      expect(store!.$effects$?.size).toBe(0);
    });

    it('should clear task effects when removing a component', async () => {
      const { vParent, container } = vnode_fromJSX(<Fragment />);
      const signal = createSignal('initial') as SignalImpl;

      const Child = component$(() => {
        useTask$(({ track }) => track(signal));
        return <span />;
      });

      const child = _jsxSorted(Child, null, null, null, 3, null) as unknown as JSXChildren;
      const journal: VNodeJournal = [];
      vnode_setProp(vParent, NODE_DIFF_DATA_KEY, child);
      markVNodeDirty(container, vParent, ChoreBits.NODE_DIFF);
      _flushJournal(journal);
      await container.$renderPromise$;

      expect(signal.$effects$?.size).toBeGreaterThan(0);

      const cleanupJournal: VNodeJournal = [];
      await vnode_diff(container, cleanupJournal, <Fragment />, vParent, vParent, null);
      _flushJournal(cleanupJournal);
      await container.$renderPromise$;

      expect(signal.$effects$?.size).toBe(0);
    });
  });
});
