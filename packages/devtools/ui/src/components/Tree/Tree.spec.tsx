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

const ChangingTree = component$(({ expandLevel }: { expandLevel: number }) => {
  const data = useSignal<TreeNode[]>([{ id: 'parent' }]);
  return (
    <>
      <button
        onClick$={() => {
          data.value = [{ id: 'parent', children: [{ id: 'child' }] }];
        }}
      >
        Add child
      </button>
      <Tree data={data} expandLevel={expandLevel} animate={false} />
    </>
  );
});

test.each([0, 2])('a node that gains children toggles at expandLevel %i', async (expandLevel) => {
  const { container, document } = await ssrRenderToDom(<ChangingTree expandLevel={expandLevel} />);
  const childVisible = () => Boolean(document.querySelector('[data-node-id="child"]'));

  await trigger(container.element, 'button', 'click');
  expect(childVisible()).toBe(expandLevel > 0);
  await trigger(container.element, '[data-node-id="parent"]', 'click');
  expect(childVisible()).toBe(expandLevel === 0);
});
