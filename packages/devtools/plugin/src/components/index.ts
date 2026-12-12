import { QRL_COMPONENT_CONTEXT, type Component } from '@qwik.dev/devtools/kit';
import type { ServerContext } from '../types';
import fsp from 'node:fs/promises';
import fg from 'fast-glob';

const componentCall = QRL_COMPONENT_CONTEXT.replace('$', '\\$') + '\\(';
const defaultComponent = new RegExp(String.raw`export\s+default\s+${componentCall}\s*.*\s*\);`);
const namedComponent = new RegExp(
  String.raw`export\s+(?:const|let|var|function|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*${componentCall}`
);

export const getComponentsFunctions = ({ config }: ServerContext) => {
  const getComponents = async (): Promise<Component[]> => {
    const components: Component[] = [];

    const filesOnSrc = await fg(`${config.root}/src/**/*.tsx`, {
      onlyFiles: true,
    });

    const componentsFiles = filesOnSrc.filter((file) => !file.includes('/src/routes/'));

    const componentsSourceCode = await Promise.all(
      componentsFiles.map(async (file) => {
        const sourceCode = await fsp.readFile(file, 'utf-8');

        return {
          file,
          sourceCode,
        };
      })
    );

    for (const { sourceCode, file } of componentsSourceCode) {
      if (!sourceCode.includes(QRL_COMPONENT_CONTEXT)) {
        continue;
      }

      const name = defaultComponent.test(sourceCode)
        ? 'default'
        : (namedComponent.exec(sourceCode)?.[1] ?? 'default');

      components.push({
        fileName: file.split('/').pop()!,
        name,
        file,
      });
    }

    return components;
  };

  return {
    getComponents,
  };
};
