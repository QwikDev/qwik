import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { transformModule } from '../../../src/optimizer/transform/index.js';
import { mkFilePath, mkSourceText } from '../../../src/optimizer/types/brands.js';

describe('GIVEN a component that reads `_capturesObj` and holds a QRL with a capture', () => {
  it.each(['@qwik.dev/core', '@qwik.dev/core/internal'])(
    'GIVEN it imports `_capturesObj` from `%s` THEN each segment imports it once',
    (source) => {
      const result = transformModule({
        input: [
          {
            path: mkFilePath('test.tsx'),
            code: mkSourceText(`
import { $, component$, useSignal } from '@qwik.dev/core';
import { _capturesObj } from '${source}';
export const App = component$(() => {
  const count = useSignal(0);
  return $(() => [_capturesObj, count.value]);
});
`),
          },
        ],
        srcDir: mkFilePath('.'),
        entryStrategy: { type: 'segment' },
      });

      for (const { path, code } of result.modules) {
        expect(parseSync(path, code, { showSemanticErrors: true }).errors).toEqual([]);
      }
    }
  );
});
