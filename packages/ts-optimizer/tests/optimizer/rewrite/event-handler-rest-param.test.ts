import { describe, expect, it } from 'vitest';
import { transformModule } from '../../../src/optimizer/transform/index.js';
import { mkFilePath, mkSourceText } from '../../../src/optimizer/types/brands.js';

function transform(code: string) {
  return transformModule({
    input: [{ path: mkFilePath('test.tsx'), code: mkSourceText(code) }],
    srcDir: mkFilePath('.'),
    transpileTs: true,
    transpileJsx: true,
    mode: 'dev',
  });
}

function segmentCode(result: ReturnType<typeof transform>, marker: string): string {
  const segment = result.modules.find((mod) => mod.kind === 'segment' && mod.code.includes(marker));
  if (!segment) {
    throw new Error(`segment containing ${marker} not found`);
  }
  return segment.code;
}

function parentCode(result: ReturnType<typeof transform>): string {
  const parent = result.modules.find(
    (mod) => mod.kind !== 'parent' && mod.code.includes('_jsxSorted')
  );
  if (!parent) {
    throw new Error('component segment not found');
  }
  return parent.code;
}

describe('event handler rest parameter', () => {
  it('GIVEN a rest handler that captures a signal THEN the rest stays last and the signal is captured', () => {
    const result = transform(`
import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const last = useSignal('');
  return <button onClick$={(...args) => { last.value = args[0].type; }}>{last.value}</button>;
});
`);
    const handler = segmentCode(result, 'args[0].type');
    const parent = parentCode(result);

    expect(handler).toMatch(/\(\.\.\.args\)\s*=>/);
    expect(handler).toContain('last = _capturesObj._[0]');
    expect(handler).not.toMatch(/\(\.\.\.args,/);
    expect(parent).toContain('.w([');
    expect(parent).not.toContain('"q:p"');
  });

  it('GIVEN a handler whose second parameter is a rest THEN the rest stays last', () => {
    const result = transform(`
import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const last = useSignal('');
  return <button onClick$={(event, ...args) => { last.value = event.type + args.length; }}>{last.value}</button>;
});
`);
    const handler = segmentCode(result, 'args.length');

    expect(handler).toMatch(/\(event,\s*\.\.\.args\)\s*=>/);
    expect(handler).toContain('last = _capturesObj._[0]');
  });

  it('GIVEN a rest handler in a loop THEN the item and the signal stay captures', () => {
    const result = transform(`
import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const last = useSignal('');
  const items = ['a'];
  return <div>{items.map((item) => <button onClick$={(...args) => { last.value = item + args[0].type; }}>{last.value}</button>)}</div>;
});
`);
    const handler = segmentCode(result, 'args[0].type');
    const parent = parentCode(result);

    expect(handler).toMatch(/\(\.\.\.args\)\s*=>/);
    expect(handler).toMatch(/let .*(item|last)/);
    expect(handler).not.toMatch(/\(args,\s*_1/);
    expect(parent).toContain('.w([');
    expect(parent).not.toContain('"q:p"');
  });

  it('GIVEN a named handler that captures a signal THEN the capture is still lifted into a parameter', () => {
    const result = transform(`
import { component$, useSignal } from '@qwik.dev/core';
export const App = component$(() => {
  const last = useSignal('');
  return <button onClick$={() => { last.value = 'click'; }}>{last.value}</button>;
});
`);
    const handler = segmentCode(result, 'last.value = "click"');

    expect(handler).toMatch(/\(_,\s*_1,\s*last\)\s*=>/);
  });
});
