import { describe, expect, it } from 'vitest';
import { foldBodySimplifiableExpressions } from '../../../src/optimizer/jsx/simplify';

describe('foldBodySimplifiableExpressions', () => {
  it('leaves a minified boolean as written: `return!0` stays `return!0`', () => {
    const body = '(t)=>{if(null===t)return!0;return!1}';
    expect(foldBodySimplifiableExpressions(body)).toBe(body);
  });

  it('keeps a folded constant apart from the keyword before it: `return-1+2` gives `return 1`', () => {
    expect(foldBodySimplifiableExpressions('(a)=>{return-1+2}')).toBe('(a)=>{return 1}');
  });

  it('keeps a folded negative apart from a minus before it: `a-1*-1` gives `a- -1`', () => {
    expect(foldBodySimplifiableExpressions('(a)=>a-1*-1')).toBe('(a)=>a- -1');
  });
});
