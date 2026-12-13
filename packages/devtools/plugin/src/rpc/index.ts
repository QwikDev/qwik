import { ServerFunctions } from '@qwik.dev/devtools/kit';
import { getAssetsFunctions } from '../assets';
import { getBuildAnalysisFunctions } from '../build-analysis';
import { ServerContext } from '../types';
import { getRouteFunctions } from '../routes';
import { getNpmFunctions } from '../npm';
import { getComponentsFunctions } from '../components';
import { getModulesContent } from '../inspect';
import { getInsightsFunctions } from '../insights';
import { getInspectPath } from '../plugin/inspect-backend';

export function getServerFunctions(ctx: ServerContext): ServerFunctions {
  return {
    healthCheck: () => true,
    getInspectPath: () => getInspectPath(ctx.server),
    ...getAssetsFunctions(ctx),
    ...getComponentsFunctions(ctx),
    ...getRouteFunctions(ctx),
    ...getNpmFunctions(ctx),
    ...getBuildAnalysisFunctions(ctx),
    ...getModulesContent(ctx),
    ...getInsightsFunctions(ctx),
  };
}
