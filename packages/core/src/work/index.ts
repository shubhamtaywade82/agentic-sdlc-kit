// packages/core/src/work/index.ts — work intake (ADR-0052).
export { classifyWork, type WorkRequestInput } from './classify.js';
export { WORK_RECIPES, type WorkRecipe } from './recipes.js';
export {
  discoverSkillPacks,
  parseSkillPackManifest,
  skillPackSearchRoots,
  type PackSkill,
  type SkillPack,
  type SkillPackDiscovery,
  type SkillPackSearch,
} from './skill-packs.js';
export { MAX_SKILLS, packServes, platformCapabilities, selectSkills } from './capabilities.js';
export { HARD_DENIES, routeWork, type RouteWorkOptions } from './route.js';
export { WORK_BRIEF_CAP, formatWorkBrief } from './brief.js';
export { diffTreeDigests, recordTreeDigest } from './tree-digest.js';
export type { TreeChange, TreeChangeKind, TreeDiff, TreeDigest } from './tree-digest.js';
export { checkSourceReferences, findSourceReferences } from './citations.js';
export type {
  CitationReport,
  InvalidReason,
  InvalidReference,
  SourceReference,
} from './citations.js';
