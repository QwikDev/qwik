import { describe, expect, test } from 'vitest';
import {
  BASE_GRAPH_SLICE_FILE,
  getGraphSliceFileName,
  REST_GRAPH_SLICE_FILE,
} from './graph-slices';

const routeAndLayoutKeys = [
  'about/',
  '[...slug]/',
  'docs/[...slug]/',
  'es/(group)/about/',
  'player/[userId]/',
  'a~b/',
  'a~7E/',
  'a%7E/',
  '100%/',
  'a*b/',
  "it's/",
  'Layout',
  'PlayerUseridLayout',
];

describe('graph slice file names', () => {
  test("names a slice so a URL finds its file: 'docs/[...slug]/' gives 'docs~2F~5B...slug~5D~2F.json'", () => {
    expect(getGraphSliceFileName('docs/[...slug]/')).toBe('docs~2F~5B...slug~5D~2F.json');
  });

  test.each(routeAndLayoutKeys)(
    'gives %s a name that needs no escaping in a URL and is valid on any filesystem',
    (key) => {
      const fileName = getGraphSliceFileName(key);

      expect(encodeURIComponent(fileName)).toBe(fileName);
      expect(fileName).not.toMatch(/[<>:"/\\|?*%]/);
    }
  );

  test('gives every key its own name: no two route or layout keys share a file', () => {
    const fileNames = routeAndLayoutKeys.map(getGraphSliceFileName);

    expect(new Set(fileNames).size).toBe(routeAndLayoutKeys.length);
  });

  test("never gives a key the base or the rest slice's name: 'base' and 'rest' get their own files", () => {
    const fileNames = ['base', 'rest', '@base', '@rest'].map(getGraphSliceFileName);

    expect(fileNames).not.toContain(BASE_GRAPH_SLICE_FILE);
    expect(fileNames).not.toContain(REST_GRAPH_SLICE_FILE);
  });
});
