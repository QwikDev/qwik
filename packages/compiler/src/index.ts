/**
 * The compiler pipeline: `analyseModule` → `linkPlans` → per-target generators.
 *
 * See ./DESIGN.md for the architecture and model rationale, ./README.md for the layout.
 */
export * from './schema';
export { createLibraryPlan, readLibraryPlan, type LibraryPlan } from './library-plan';
export { analyseModule, type AnalyseInput, type AnalyseOptions } from './analyse/analyse-module';
export { InvalidModuleError, UnsupportedError } from './errors';
export { isRenderPartContext } from './words';
export {
  linkPlans,
  ResolutionKind,
  SideEffects,
  type LinkEntry,
  type ResolverSnapshot,
} from './link/link-plans';
export { generateJsCsr } from './generate/js-csr';
export { generateJsSsr } from './generate/js-ssr';
export { getSegmentAnalysis } from './generate/qrl-chunks';
export { type GenerateOutput, type PresentationOptions } from './generate/output';
export { deadStrippedEdges } from './link/strip';
export { transformModules } from './transform-modules';
export { extractRenderRoots, type ExtractedRenderRoot } from './render-roots';
