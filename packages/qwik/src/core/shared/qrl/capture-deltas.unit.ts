import { describe, expect, it } from 'vitest';
import { qrlCaptureRootIds } from './capture-deltas';

describe('qrlCaptureRootIds', () => {
  it("adds up plain capture deltas: '3 1 2' gives roots 3, 4 and 6", () => {
    expect(qrlCaptureRootIds('3 1 2')).toEqual([3, 4, 6]);
  });

  it("counts a QRL's captures from its symbol's root: '7#1#3 1' gives roots 11 and 12", () => {
    expect(qrlCaptureRootIds('7#1#3 1')).toEqual([11, 12]);
  });

  it("gives no root for a QRL that captures nothing: '7#1' gives none", () => {
    expect(qrlCaptureRootIds('7#1')).toEqual([]);
  });
});
