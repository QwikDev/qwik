import { confirm, intro, isCancel, log } from '@clack/prompts';
import type { AppCommand } from '../utils/app-command';
import { bgMagenta, bgRed, bold, green } from 'kleur/colors';
import { bye } from '../utils/utils';
import { removePackage, replacePackage, updatePackageJsons } from './replace-package';
import { nextSteps, takeWarnings, V2_BEHAVIOR_CHANGES, warn, warnMentions } from './report';
import { hasV1Libraries } from './tools/v1-libraries';
import { updateConfigurations } from './update-configurations';
import {
  installTsMorph,
  removeTsMorphFromPackageJson,
  updateDependencies,
} from './update-dependencies';

export async function runV2Migration(app: AppCommand) {
  intro(
    `✨  ${bgMagenta(' This command will migrate your Qwik application from v1 to v2')}\n` +
      `This includes the following: \n` +
      `  - "@builder.io/qwik", "@builder.io/qwik-city" and "@builder.io/qwik-react" packages will be rescoped to "@qwik.dev/core", "@qwik.dev/router" and "@qwik.dev/react" respectively \n` +
      `  - renamed and removed APIs will be updated in your code \n` +
      `  - options will be added to keep the v1 behavior where v2 changed it (e.g. \`strictLoaders: false\`) \n` +
      `  - "tsconfig.json", "package.json" and the related dependencies (e.g. Vite 8) will be updated \n` +
      `  - changes that need your attention will be listed at the end \n` +
      `On an app already on v2, only the updates for the current v2 release are applied.\n\n` +
      `${bold(bgRed('Warning: migration tool is experimental, commit your changes before running it'))}`
  );
  const proceed = await confirm({
    message: 'Do you want to proceed?',
    initialValue: true,
  });

  if (isCancel(proceed) || !proceed) {
    bye();
  }

  try {
    const isV1App = dependsOnQwikV1();
    const installedTsMorph = await installTsMorph();
    const { codemods, projectCodemods, upgradeCodemods, runCodemods, findV1Files } =
      await import('./codemods');
    if (isV1App) {
      runCodemods([...codemods, ...upgradeCodemods], projectCodemods);
      rescopeV1Packages();
    } else {
      runCodemods(upgradeCodemods);
      const v1Files = findV1Files();
      if (v1Files.length) {
        runCodemods(codemods, [], v1Files);
        rescopeV1Packages(v1Files);
        for (const path of v1Files.filter((p) => /(^|\/)routes\//.test(p))) {
          warn(
            path,
            'migrated without the route steps of a first migration: v2 renders an `error` file as an error boundary, and runs middleware on SPA navigation only through a route loader.'
          );
        }
        log.info(
          `${bold('Migrated the files that still import Qwik 1:')}\n${v1Files.map((f) => `  - ${f}`).join('\n')}`
        );
      }
    }

    if (installedTsMorph) {
      await removeTsMorphFromPackageJson();
    }

    updateConfigurations();

    let installError: unknown;
    try {
      await updateDependencies({ redirectV1Packages: hasV1Libraries() });
    } catch (error) {
      installError = error;
    }
    const warnings = takeWarnings();
    if (isV1App) {
      log.info(
        `${bold('Behavior changes of v2 that could not be migrated:')}\n${V2_BEHAVIOR_CHANGES.map((c) => `  - ${c}`).join('\n')}`
      );
    }
    if (warnings.length) {
      log.warn(
        `${bold('Some changes need your attention:')}\n${warnings.map((w) => `  - ${w}`).join('\n')}`
      );
    }
    if (!installError) {
      log.success(
        green(
          isV1App
            ? 'Your application has been successfully migrated to v2!'
            : 'Your application has been updated to the current v2 release!'
        )
      );
    }
    log.info(
      `${bold('Next steps to use the v2 defaults and recommended settings:')}\n${nextSteps()
        .map((step, i) => `  ${i + 1}. ${step}`)
        .join('\n')}`
    );
    if (installError) {
      log.error(
        'The code is migrated, but installing the dependencies failed. Run the install yourself to see why, fix it, then run migrate-v2 again.'
      );
      throw installError;
    }
  } catch (error) {
    console.error(error);
    throw error;
  }
}

/** Whether the app is still on v1, the v1 steps would break a v2 app. */
function dependsOnQwikV1() {
  let found = false;
  // returns false, so it only reads the package.json files
  updatePackageJsons((deps) => {
    found ||= '@builder.io/qwik' in deps || '@builder.io/qwik-city' in deps;
    return false;
  });
  return found;
}

/** Rescopes the v1 packages and reports mentions of v1 internals. */
function rescopeV1Packages(paths?: string[]) {
  removePackage('@builder.io/qwik-labs');
  warnMentions('⭐️', 'scoped style classes use the `⚡️` prefix instead of `⭐️` in v2.', paths);
  warnMentions('q-data.json', 'v2 fetches route data from `q-loader-*.json` files instead.', paths);
  warnMentions(
    'qwik/json',
    'v2 serializes the state into `qwik/state` and `qwik/vnode` scripts.',
    paths
  );
  for (const attr of ['[on:', 'on-window:', 'on-document:']) {
    warnMentions(attr, 'v2 renders listeners as `q-e:`, `q-w:` and `q-d:` attributes.', paths);
  }
  warnMentions(
    '@builder.io/qwik-auth',
    '"@builder.io/qwik-auth" has no v2 version, use "@auth/qwik" (see https://qwik.dev/docs/integrations/authjs/).',
    paths
  );
  warnMentions(
    '@qwik-city-not-found-paths',
    '"@qwik-city-not-found-paths" does not exist in v2, the router renders 404 pages itself.',
    paths
  );
  // the vercel-edge adapter writes its routes config for this function name
  replacePackage('_qwik-city.func', '_qwik-router.func', true, paths);
  replacePackage('@qwik-city-plan', '@qwik-router-config', true, paths);
  replacePackage('@qwik-city-entries', '@qwik-router-entries', true, paths);
  replacePackage('@qwik-city-sw-register', '@qwik-router-sw-register', true, paths);
  replacePackage(
    '@qwik-city-static-paths',
    '@qwik.dev/router/middleware/request-handler',
    true,
    paths
  );
  replacePackage(
    '@builder.io/qwik-city/adapters/static/vite',
    '@qwik.dev/router/adapters/ssg/vite',
    true,
    paths
  );
  replacePackage('@builder.io/qwik-city/static', '@qwik.dev/router/ssg', true, paths);
  replacePackage('@builder.io/qwik-city', '@qwik.dev/router', false, paths);
  replacePackage('@builder.io/qwik-react', '@qwik.dev/react', false, paths);
  // "@builder.io/qwik" should be the last one because it's name is a substring of the package names above
  replacePackage('@builder.io/qwik', '@qwik.dev/core', false, paths);
}
