import { createDOM } from '@qwik.dev/core/testing';
import { describe, expect, test } from 'vitest';
import { QrlChunks } from './QrlChunks';

const report = [
  { source: 'cart.tsx', symbol: 'add', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'remove', chunk: 'shared.js', size: 100 },
  { source: 'cart.tsx', symbol: 'render', chunk: 'cart.js', size: 40 },
  { source: 'header.tsx', symbol: 'open', chunk: 'shared.js', size: 100 },
];

describe('QRL Chunks', () => {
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
