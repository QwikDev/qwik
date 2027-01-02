import { describe, expect, it } from 'vitest';
import { component$, componentQrl } from '../core/shared/component.public';
import { inlinedQrl } from '../core/shared/qrl/qrl';
import { useSignal } from '../core/use/use-signal';
import { ssrRenderToDom } from '../testing/rendering.unit-util';
import { trigger } from '../testing/element-fixture';
import {
  encodeAsAlphanumeric,
  vNodeData_closeFragment,
  vNodeData_createSsrNodeReference,
  vNodeData_openFragment,
  OPEN_FRAGMENT,
  type VNodeData,
} from './vnode-data';
import {
  vnode_getProp,
  vnode_getVNodeForChildNode,
  vnode_locate,
  vnode_setProp,
} from '../core/client/vnode-utils';
import { ELEMENT_PROPS, OnRenderProp, QComponentHash } from '../core/shared/utils/markers';
import { type QRLInternal } from '../core/shared/qrl/qrl-class';
import type { DomContainer } from '../core/client/dom-container';
import { createContextId, useContext, useContextProvider } from '@qwik.dev/core';
import { VNodeDataFlag } from './types';

const debug = false;

describe('vnode data', () => {
  it('scans sibling references without rereading the entire prefix', () => {
    let reads = 0;
    const vNodeData = new Proxy([VNodeDataFlag.NONE] as VNodeData, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^[1-9]\d*$/.test(key)) {
          reads++;
        }
        return Reflect.get(target, key, receiver);
      },
    });

    for (let i = 0; i < 100; i++) {
      vNodeData_openFragment(vNodeData, {});
      vNodeData_createSsrNodeReference(null, vNodeData, 1, [], null);
      vNodeData_closeFragment(vNodeData);
    }

    expect(reads).toBeLessThan(1000);
  });

  it('recomputes references after inserting before the scanned prefix', () => {
    const vNodeData: VNodeData = [VNodeDataFlag.NONE];
    for (let i = 0; i < 20; i++) {
      vNodeData_openFragment(vNodeData, {});
      vNodeData_createSsrNodeReference(null, vNodeData, 1, [], null);
      vNodeData_closeFragment(vNodeData);
    }

    vNodeData.splice(1, 0, {}, OPEN_FRAGMENT);
    vNodeData_openFragment(vNodeData, {});
    const cached = vNodeData_createSsrNodeReference(null, vNodeData, 1, [], null);
    const fresh = vNodeData_createSsrNodeReference(null, [...vNodeData] as VNodeData, 1, [], null);

    expect(cached.id).toBe(fresh.id);
  });

  describe('encodeAsAlphanumeric', () => {
    it('should return A for 0', () => {
      expect(encodeAsAlphanumeric(0)).toEqual('A');
    });
    it('should return B for 1', () => {
      expect(encodeAsAlphanumeric(1)).toEqual('B');
    });
    it('should return K for 10', () => {
      expect(encodeAsAlphanumeric(10)).toEqual('K');
    });
    it('should return Z for 25', () => {
      expect(encodeAsAlphanumeric(25)).toEqual('Z');
    });
    it('should return bA for 26', () => {
      expect(encodeAsAlphanumeric(26)).toEqual('bA');
    });
    it('should return dW for 100', () => {
      expect(encodeAsAlphanumeric(100)).toEqual('dW');
    });
    it('should return bmM for 1000', () => {
      expect(encodeAsAlphanumeric(1000)).toEqual('bmM');
    });
    it('should return ouQ for 10000', () => {
      expect(encodeAsAlphanumeric(10000)).toEqual('ouQ');
    });
  });
  describe('integration tests', () => {
    const cId = createContextId<number>('cId');

    it('preserves a cold component when its resumed parent rerenders', async () => {
      const Child = componentQrl(inlinedQrl(() => <input id="child" />, 's_child'));
      const Parent = component$(() => {
        const visible = useSignal(false);
        return (
          <>
            <button onClick$={() => (visible.value = true)}>show</button>
            <Child key="child" />
            {visible.value && <span>visible</span>}
          </>
        );
      });

      const { container, document } = await ssrRenderToDom(<Parent />, { debug });
      const input = document.querySelector('#child')!;
      keepOnlyComponentIdentity(container, input);

      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('#child')).toBe(input);
      expect(document.querySelector('span')?.textContent).toBe('visible');
    });

    it('replaces a cold component when its type changes under the same key', async () => {
      const First = componentQrl(inlinedQrl(() => <input id="first" />, 's_first'));
      const Second = componentQrl(inlinedQrl(() => <input id="second" />, 's_second'));
      const Parent = component$(() => {
        const second = useSignal(false);
        const Child = second.value ? Second : First;
        return (
          <>
            <button onClick$={() => (second.value = true)}>change</button>
            <Child key="child" />
          </>
        );
      });

      const { container, document } = await ssrRenderToDom(<Parent />, { debug });
      const input = document.querySelector('#first')!;
      keepOnlyComponentIdentity(container, input);

      await trigger(document.body, 'button', 'click');

      expect(document.querySelector('#first')).toBeFalsy();
      expect(document.querySelector('#second')).not.toBe(input);
    });

    it('components inside the div', async () => {
      const Component = component$<RefIdProp>(({ refId }) => {
        const data = useSignal(1);
        // Make sure the component is stored
        useContextProvider(cId, 3);
        useContext(cId);
        return (
          <div onClick$={() => data.value++} data-x={data.value} id={refId}>
            <span>{data.value}</span>
          </div>
        );
      });
      const Parent = componentQrl(
        inlinedQrl(() => {
          return (
            <div>
              <Component refId="1" />
              <Component refId="2" />
            </div>
          );
        }, 's_parent')
      );

      const { container } = await ssrRenderToDom(<Parent />, { debug });

      expectVNodeRefProp(container, '4A', '1');
      expectVNodeRefProp(container, '4B', '2');
    });

    it('components inside the fragments', async () => {
      const Component = component$<RefIdProp>(({ refId }) => {
        const data = useSignal(1);
        // Make sure the component is stored
        useContextProvider(cId, 3);
        useContext(cId);
        return (
          <div onClick$={() => data.value++} id={refId}>
            <span>{data.value}</span>
          </div>
        );
      });
      const Parent = componentQrl(
        inlinedQrl(() => {
          return (
            <>
              <Component refId="1" />
              <Component refId="2" />
            </>
          );
        }, 's_parent')
      );

      const { container } = await ssrRenderToDom(<Parent />, { debug });

      expectVNodeRefProp(container, '3AAA', '1');
      expectVNodeRefProp(container, '3AAB', '2');
    });

    it('components inside the fragments and divs', async () => {
      const Component = component$<RefIdProp>(({ refId }) => {
        const data = useSignal(1);
        // Make sure the component is stored
        useContextProvider(cId, 3);
        useContext(cId);
        return (
          <>
            <span onClick$={() => data.value++} id={refId}>
              {data.value}
            </span>
          </>
        );
      });
      const Parent = componentQrl(
        inlinedQrl(() => {
          return (
            <>
              <div>
                <Component refId="1" />
              </div>
              <Component refId="2" />
              <div>
                <div>
                  <Component refId="3" />
                </div>
              </div>
              <Component refId="4" />
            </>
          );
        }, 's_parent')
      );

      const { container } = await ssrRenderToDom(<Parent />, { debug });

      expectVNodeSymbol(container, '3A', 'parent');
      expectVNodeRefProp(container, '4A', '1');
      expectVNodeRefProp(container, '3AAB', '2');
      expectVNodeRefProp(container, '8A', '3');
      expectVNodeRefProp(container, '3AAD', '4');
    });

    it('nested components inside the fragments and the divs', async () => {
      const Nested = component$<RefIdProp>(({ refId }) => {
        const data = useSignal(2);
        // Make sure the component is stored
        useContextProvider(cId, 3);
        useContext(cId);
        return (
          <>
            <span onClick$={() => data.value++} id={refId}>
              {data.value}
            </span>
          </>
        );
      });

      const Component = component$<NestedRefIdProp>(({ hostRefId, nestedRefId }) => {
        const data = useSignal(1);
        return (
          <>
            <span id={hostRefId}>{data.value}</span>
            <Nested refId={nestedRefId} />
          </>
        );
      });

      const Parent = componentQrl(
        inlinedQrl(() => {
          return (
            <>
              <div>
                <Component hostRefId="1" nestedRefId="2" />
              </div>
              <Component hostRefId="3" nestedRefId="4" />
              <div>
                <div>
                  <Component hostRefId="5" nestedRefId="6" />
                </div>
              </div>
              <Component hostRefId="7" nestedRefId="8" />
            </>
          );
        }, 's_parent')
      );

      const { container } = await ssrRenderToDom(<Parent />, { debug });

      expectVNodeSymbol(container, '3A', 'parent');
      expectVNodeProps(container, '4A', { hostRefId: '1', nestedRefId: '2' });
      expectVNodeRefProp(container, '4AAB', '2');
      expectVNodeProps(container, '3AAB', { hostRefId: '3', nestedRefId: '4' });
      expectVNodeRefProp(container, '3AABAB', '4');
      expectVNodeProps(container, '10A', { hostRefId: '5', nestedRefId: '6' });
      expectVNodeRefProp(container, '10AAB', '6');
      expectVNodeProps(container, '3AAD', { hostRefId: '7', nestedRefId: '8' });
      expectVNodeRefProp(container, '3AADAB', '8');
    });
  });
  it('fragment as child of HTML', async () => {
    const { vNode } = await ssrRenderToDom(
      <>
        <head></head>
        <body></body>
      </>,
      { debug, raw: true }
    );

    expect(vNode).toMatchVDOM(
      <>
        <head></head>
        <body></body>
      </>
    );
  });
});

interface NestedRefIdProp {
  hostRefId: string;
  nestedRefId: string;
}

interface RefIdProp {
  refId: string;
}

function expectVNodeSymbol(container: DomContainer, vNodeId: string, cmpSymbol: string) {
  const vnode = vnode_locate(container.rootVNode, vNodeId);

  expect(
    vnode_getProp<QRLInternal>(vnode, OnRenderProp, container.$getObjectById$)?.$hash$
  ).toEqual(cmpSymbol);
}

function expectVNodeProps(container: DomContainer, vNodeId: string, props: any) {
  const vnode = vnode_locate(container.rootVNode, vNodeId);
  const elementProps = vnode_getProp<any>(vnode, ELEMENT_PROPS, container.$getObjectById$);

  // TODO(hack): elementProps object does not contain fields because it is a PropsProxy,
  // so we need to manually read the property value and create a new object
  const propsObject: Record<string, any> = {};
  if (elementProps.refId) {
    propsObject['refId'] = elementProps.refId;
  }
  if (elementProps.hostRefId) {
    propsObject['hostRefId'] = elementProps.hostRefId;
  }
  if (elementProps.nestedRefId) {
    propsObject['nestedRefId'] = elementProps.nestedRefId;
  }
  expect(propsObject).toEqual(props);
}

function expectVNodeRefProp(container: DomContainer, vNodeId: string, refIdPropValue: string) {
  const props: RefIdProp = {
    refId: refIdPropValue,
  };
  expectVNodeProps(container, vNodeId, props);
}

function keepOnlyComponentIdentity(container: DomContainer, element: Element) {
  const bodyVNode = vnode_getVNodeForChildNode(container.rootVNode, element.ownerDocument.body);
  const elementVNode = vnode_getVNodeForChildNode(bodyVNode, element);
  const componentVNode = elementVNode.parent!;
  const componentQrl = vnode_getProp<QRLInternal>(
    componentVNode,
    OnRenderProp,
    container.$getObjectById$
  )!;
  vnode_setProp(componentVNode, QComponentHash, componentQrl.$hash$);
  vnode_setProp(componentVNode, OnRenderProp, null);
}
