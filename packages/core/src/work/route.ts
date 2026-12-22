// packages/core/src/work/route.ts
//
// routeWork (ADR-0052): request + repository → WorkRoute. Composes the
// classifier, the recipe of the primary kind, the starting point (branch,
// uncommitted work, unfinished Kit runs), the detected stacks and the
// capabilities that apply. Read-only: it reads git, the Kit state root and
// pack manifests, and writes nothing. The route is advice; it authorizes
// nothing and starts nothing.

import {
  STRICTNESS_DEFAULT,
  WorkRouteSchema,
  type EcosystemStatus,
  type RiskBand,
  type StrictnessMode,
  type WorkKindScore,
  type WorkRoute,
  type WorkStartingPoint,
} from '@agentic-sdlc-kit/contracts';
import { detectGitState } from '../discovery/git-scanner.js';
import { detectStacks } from '../discovery/stack-detector.js';
import { listFeatureRunStates } from '../workflows/next-action/list.js';
import { promises as fs } from 'node:fs';
import { createRepoView, type RepoView } from '../packs/evidence.js';
import { platformCapabilities, packServes, selectSkills, servingPacks } from './capabilities.js';
import { classifyWork, type WorkRequestInput } from './classify.js';
import { WORK_RECIPES } from './recipes.js';
import { discoverSkillPacks, type SkillPackDiscovery } from './skill-packs.js';

export interface RouteWorkOptions {
  readonly projectRoot: string;
  /** The resolved strictness (`resolveStrictness`); omitted, `STRICTNESS_DEFAULT` (enforced), never advisory. */
  readonly strictness?: StrictnessMode;
  /** Home directory for installed packs; omitted, only project and env roots are searched. */
  readonly home?: string;
  readonly env?: NodeJS.ProcessEnv;
  /** Already-discovered packs (tests, a long-lived server); skips discovery. */
  readonly packs?: SkillPackDiscovery;
  /** Facts from `kit ecosystem status`; omitted, ecosystem components count as absent. */
  readonly ecosystem?: EcosystemStatus;
}

/** Controls that refuse whatever the route says (sdlc-guard, secret-guard, autonomy policy). */
export const HARD_DENIES: readonly string[] = [
  'secrets in files, commands or output (secret-guard)',
  'destructive commands and production data changes without approval (sdlc-guard)',
  'agent writes to Kit state, journals and criteria locks (control plane)',
  'commit, push, PR, release and publish without fresh passing evidence (POL-06)',
];

const RISK_ORDER: readonly RiskBand[] = ['R0', 'R1', 'R2', 'R3', 'R4'];

function highest(bands: readonly RiskBand[]): RiskBand {
  return bands.reduce((a, b) => (RISK_ORDER.indexOf(b) > RISK_ORDER.indexOf(a) ? b : a), 'R0');
}

async function startingPoint(projectRoot: string): Promise<WorkStartingPoint> {
  const git = await detectGitState(projectRoot);
  const runs = await listFeatureRunStates(projectRoot).catch(() => []);
  const activeRuns = runs
    .filter((r) => Object.values(r.state.tasks).some((t) => t.phase !== 'completed'))
    .map((r) => r.featureId)
    .sort();
  return { isRepo: git.isRepo, branch: git.branch, dirty: git.dirty, activeRuns };
}

/** Primary steps, then up to two distinct steps from each further kind. */
function composeRecipe(kinds: readonly WorkKindScore[]): string[] {
  const [primary, ...rest] = kinds;
  const steps = [...WORK_RECIPES[primary!.kind].steps];
  for (const { kind } of rest) {
    const extra = WORK_RECIPES[kind].steps.filter((s) => !steps.includes(s)).slice(0, 2);
    steps.push(...extra.map((s) => `[${kind}] ${s}`));
  }
  return steps;
}

function advisoriesFor(kinds: readonly WorkKindScore[], start: WorkStartingPoint): string[] {
  const advisories = [...WORK_RECIPES[kinds[0]!.kind].advisories];
  if (start.dirty)
    advisories.push(
      'The working tree has uncommitted changes: treat them as existing work to keep.',
    );
  if (start.activeRuns.length > 0) {
    advisories.push(
      `Unfinished Kit runs: ${start.activeRuns.join(', ')}. kit next tells what each expects.`,
    );
  }
  return advisories;
}

function packLimitations(discovery: SkillPackDiscovery, stacks: readonly string[]): string[] {
  const limitations = discovery.problems.map((p) => `Skill pack manifest unreadable: ${p}`);
  if (stacks.length > 0 && !discovery.packs.some((p) => packServes(p, stacks))) {
    limitations.push(
      `No installed skill pack serves ${stacks.join(', ')}: rely on the repository's own conventions.`,
    );
  }
  return limitations;
}

/** Read-only, bounded view for pack evidence; the root must be a realpath (core/packs/evidence). */
async function repoView(root: string): Promise<RepoView | null> {
  try {
    return createRepoView(await fs.realpath(root));
  } catch {
    return null;
  }
}

/** Route one request. Read-only; never throws for missing git, packs or ecosystem facts. */
export async function routeWork(
  request: WorkRequestInput,
  opts: RouteWorkOptions,
): Promise<WorkRoute> {
  const kinds = classifyWork(request);
  const primary = WORK_RECIPES[kinds[0]!.kind];
  const [start, detected, discovery] = await Promise.all([
    startingPoint(opts.projectRoot),
    detectStacks(opts.projectRoot).catch(() => ({ detectedStacks: [] as string[] })),
    opts.packs ??
      discoverSkillPacks({ projectRoot: opts.projectRoot, home: opts.home, env: opts.env }),
  ]);
  const stacks = detected.detectedStacks;
  const repo = await repoView(opts.projectRoot);
  const eligible = await servingPacks(discovery.packs, stacks, repo);
  const skills = selectSkills(eligible, { text: request.text, stacks, kinds });
  const platform = platformCapabilities(kinds, opts.ecosystem);
  const governedRun =
    kinds[0]!.kind === 'feature' || kinds[0]!.kind === 'fix' ? primary.governedRun : null;
  return WorkRouteSchema.parse({
    schemaVersion: 1,
    kinds,
    maturity: primary.maturity,
    verification: primary.verification,
    governedRun,
    startingPoint: start,
    stacks,
    capabilities: [...skills, ...platform.capabilities],
    posture: {
      strictness: opts.strictness ?? STRICTNESS_DEFAULT,
      ceiling: highest(kinds.map((k) => WORK_RECIPES[k.kind].ceiling)),
      hardDenies: [...HARD_DENIES],
      advisories: advisoriesFor(kinds, start),
    },
    recipe: composeRecipe(kinds),
    limitations: [...packLimitations(discovery, stacks), ...platform.limitations],
  });
}
