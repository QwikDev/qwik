import { createDOM } from '@qwik.dev/core/testing';
import { describe, expect, test } from 'vitest';
import { QrlChunks } from './QrlChunks';
import { QrlGraph } from './QrlGraph';

const report = [
  { source: 'cart.tsx', symbol: 'add', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'remove', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'render', chunk: 'cart.js', size: 40 },
  { source: 'header.tsx', symbol: 'open', chunk: 'shared.js', size: 100 },
];

describe('QRL Chunks', () => {
  test('prompts the developer to visit a page when no client modules have compiled', async () => {
    const { render, screen } = await createDOM();
    await render(<QrlGraph development rows={[]} />);
    expect(screen.querySelector('[role=status]')?.textContent).toContain('Visit a page');
    expect(screen.querySelector('.qrl-path')).toBeFalsy();
  });

  test('opens in development without a file chooser or build controls', async () => {
    const { render, screen } = await createDOM();
    await render(<QrlChunks />);
    expect(screen.querySelector('input[type=file]')).toBeFalsy();
    expect(screen.querySelector('[role=status]')).toBeTruthy();
  });

  test('traces development modules by context without implying a production size', async () => {
    const { render, screen, userEvent } = await createDOM();
    const source = 'src/shop/<cart>.tsx';
    const chunk = 'src/shop/cart.tsx_Cart_click_mlxHwcjTuME.js';
    await render(
      <QrlGraph
        development
        rows={[{ source, chunk, symbol: 'Cart_click_mlxHwcjTuME', context: 'onClick$' }]}
      />
    );
    expect(screen.querySelector('.qrl-head')?.textContent).toContain('Dev module');
    expect(screen.querySelector('.qrl-path button')?.textContent).toContain('onClick$');
    expect(screen.querySelector('.qrl-path button')?.textContent).toContain('mlxHwcjTuME');
    expect(screen.querySelector('cart')).toBeFalsy();
    expect(screen.querySelector('.qrl-source')?.getAttribute('title')).toBe(source);
    expect(screen.querySelector('.qrl-chunk')?.getAttribute('title')).toBe(chunk);
    expect(screen.querySelector('.qrl-chunk small')).toBeFalsy();
    expect(screen.querySelector('button[aria-label="Sort by size"]')).toBeFalsy();
    expect(screen.querySelector('button[aria-label="Shared only"]')).toBeFalsy();
    await userEvent('.qrl-source', 'click');
    expect(screen.querySelector('.qrl-trace')?.textContent).toContain(chunk);
  });

  test('shows shared.js once and traces all its symbols across files', async () => {
    const { render, screen, userEvent } = await createDOM();
    await render(<QrlChunks report={report} />);
    expect(screen.querySelector('input[type="file"]')).toBeFalsy();
    expect(screen.querySelectorAll('button[title="cart.tsx"]')).toHaveLength(1);
    expect(screen.querySelectorAll('button[title="shared.js"]')).toHaveLength(1);
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
    expect(screen.querySelector('button[title="add"]')).toBeFalsy();
    await userEvent('button[title="shared.js"]', 'click');
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
    expect(screen.querySelector('button[title="render"]')).toBeFalsy();
    await userEvent('button[title="open"]', 'click');
    expect(screen.querySelector('.qrl-path button[aria-pressed="true"]')?.textContent).toBe('open');
    expect(screen.querySelector('button[title="header.tsx"][data-linked]')).toBeTruthy();
    expect(screen.querySelector('button[title="shared.js"][data-linked]')).toBeTruthy();
  });

  test('traces cart.tsx to both chunks and returns to the filtered project', async () => {
    const { render, screen, userEvent } = await createDOM();
    await render(<QrlChunks report={report} />);
    await userEvent('button[aria-label="Shared only"]', 'click');
    await userEvent('button[aria-label="Zoom in"]', 'click');
    expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('120%');
    expect(screen.querySelector('button[title="cart.js"]')).toBeFalsy();
    await userEvent('button[title="cart.tsx"]', 'click');
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
    await userEvent('button[title="render"]', 'click');
    expect(screen.querySelector('button[title="cart.js"][data-linked]')).toBeTruthy();
    expect(screen.querySelector('button[title="shared.js"][data-linked]')).toBeFalsy();
    await userEvent('button[title="shared.js"]', 'click');
    expect(screen.querySelector('button[title="open"]')).toBeTruthy();
    await userEvent('button[aria-label="Back to project"]', 'click');
    expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('120%');
    expect(screen.querySelector('button[title="cart.js"]')).toBeFalsy();
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(2);
    await userEvent('button[aria-label="Reset view"]', 'click');
    expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('100%');
    expect(screen.querySelectorAll('.qrl-path')).toHaveLength(3);
  });
});

test('opens per-QRL history without resetting zoom or requesting a new execution', async () => {
  const { render, screen, userEvent } = await createDOM();
  await render(<QrlGraph development rows={report} />);
  expect(screen.querySelectorAll('.qrl-path')).toHaveLength(4);
  await userEvent('button[aria-label="Zoom in"]', 'click');
  await userEvent('button[title="add"]', 'click');
  expect(screen.querySelector('aside')?.textContent).toContain('No timing records');
  expect(screen.querySelector('aside')?.textContent).toContain('End to end');
  await userEvent('button[title="Close history"]', 'click');
  expect(screen.querySelector('aside')).toBeFalsy();
  expect(screen.querySelector('.qrl-zoom span')?.textContent).toBe('120%');
  await userEvent('button[aria-label="Live Renders"]', 'click');
  expect(screen.querySelector('aside')?.textContent).toContain('Live Renders');
  expect(screen.querySelector('aside')?.textContent).not.toMatch(/Execute|Replay/);
});

test('static reports do not show live timing controls', async () => {
  const { render, screen } = await createDOM();
  await render(<QrlChunks report={report} />);
  expect(screen.querySelector('button[aria-label="Live Renders"]')).toBeFalsy();
  expect(screen.querySelector('button[aria-label="Clear history"]')).toBeFalsy();
});
