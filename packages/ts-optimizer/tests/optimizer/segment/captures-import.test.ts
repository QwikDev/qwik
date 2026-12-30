import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import { transformModule } from '../../../src/optimizer/transform/index.js';
import { mkFilePath, mkSourceText } from '../../../src/optimizer/types/brands.js';

describe('GIVEN a component that holds a QRL with a capture', () => {
  it.each([
    { specifier: '_capturesObj', source: '@qwik.dev/core' },
    { specifier: '_capturesObj', source: '@qwik.dev/core/internal' },
    { specifier: '_capturesObj as _capturesObj2', source: '@qwik.dev/core' },
  ])(
    'GIVEN it reads `$specifier` from `$source` THEN the QRL imports `_capturesObj` once',
    ({ specifier, source }) => {
      const result = transformModule({
        input: [
          {
            path: mkFilePath('test.tsx'),
            code: mkSourceText(`
import { $, component$, useSignal } from '@qwik.dev/core';
import { ${specifier} } from '${source}';
export const App = component$(() => {
  const count = useSignal(0);
  return $(() => [${specifier.split(' as ').pop()}, count.value]);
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
      const qrl = result.modules.find(({ code }) => code.includes('_capturesObj._[0]'))!;
      expect(qrl.code).toMatch(/import \{ (.*, )?_capturesObj\b(,.*)? \} from/);
    }
  );
});
