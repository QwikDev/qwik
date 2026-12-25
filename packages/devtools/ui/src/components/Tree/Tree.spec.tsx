import { component$, useSignal } from '@qwik.dev/core';
import { ssrRenderToDom, trigger } from '@qwik.dev/core/testing';
import { expect, test } from 'vitest';
import { Tree } from './Tree';
import type { TreeNode } from './type';

const TreeFixture = component$(() => {
  const data = useSignal<TreeNode[]>([{ id: 'parent', children: [{ id: 'child' }] }]);
  return <Tree data={data} expandLevel={0} animate={false} />;
});

test('repeated clicks alternate a node between expanded and collapsed', async () => {
  const { container, document } = await ssrRenderToDom(<TreeFixture />);
  const child = () => document.querySelector('[data-node-id="child"]');

  expect(child()).toBeFalsy();
  for (const expected of [true, false, true, false]) {
    await trigger(container.element, '[data-node-id="parent"]', 'click');
    expect(Boolean(child())).toBe(expected);
  }
});
