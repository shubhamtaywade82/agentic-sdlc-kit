// packages/core/src/packs/resolve.ts
//
// Turns a loaded pack set and a repository into what the kit needs: the stacks present, the tools present,
// and the command each lifecycle step runs. It is read-only and deterministic for a given repository. The
// order of work is fixed:
//   1. a pack's detection entries hold, which yields the stacks it claims in this repository;
//   2. a claim is suppressed when a live pack supersedes that stack. Superseders are processed before the
//      packs they supersede, so a superseder that is itself suppressed cannot suppress anything;
//   3. a pack that keeps at least one stack is live, and its tools are evaluated;
//   4. each step takes, from each live pack in composition order, that pack's first command whose `when` is
//      absent or names a present tool. Contributions are concatenated, so each pack speaks once per step.

import { holds, type RepoView } from './evidence.js';
import { placeInDependencyOrder } from './graph.js';
import { stackOwners, type LoadedPack } from './pack-model.js';

export type CommandStep = 'test' | 'lint' | 'typecheck' | 'build';

export interface DetectedPack {
  readonly packId: string;
  readonly order: number;
  /** Stacks this pack still claims after suppression, in declaration order. */
  readonly stacks: readonly string[];
  /** Tools whose evidence holds, in declaration order. */
  readonly tools: readonly string[];
}

export interface Suppression {
  readonly stack: string;
  readonly owner: string;
  readonly supersededBy: string;
}

export interface CommandContribution {
  readonly packId: string;
  readonly argv: readonly string[];
}

export interface ResolvedPacks {
  /** Live packs in composition order (order, then id). */
  readonly detected: readonly DetectedPack[];
  /** Claims removed by a live superseder, sorted by owner then stack. */
  readonly suppressed: readonly Suppression[];
  readonly commands: Readonly<Record<CommandStep, readonly CommandContribution[]>>;
}

interface Live {
  readonly pack: LoadedPack;
  readonly stacks: readonly string[];
  readonly tools: readonly string[];
}

export async function resolvePacks(
  packs: readonly LoadedPack[],
  repo: RepoView,
): Promise<ResolvedPacks> {
  const ordered = [...packs].sort(byComposition);
  const claims = await claimStacks(ordered, repo);
  const { kept, suppressed } = applySupersession(ordered, claims);
  const live: Live[] = [];
  for (const pack of ordered) {
    const stacks = kept.get(pack.manifest.id);
    if (stacks !== undefined) live.push({ pack, stacks, tools: await holdingTools(pack, repo) });
  }
  return {
    detected: live.map(toDetected),
    suppressed,
    commands: {
      test: commandsFor('test', live),
      lint: commandsFor('lint', live),
      typecheck: commandsFor('typecheck', live),
      build: commandsFor('build', live),
    },
  };
}

async function claimStacks(
  packs: readonly LoadedPack[],
  repo: RepoView,
): Promise<Map<string, string[]>> {
  const claims = new Map<string, string[]>();
  for (const { manifest } of packs) {
    const stacks: string[] = [];
    for (const detection of manifest.detection) {
      if (stacks.includes(detection.stack)) continue;
      if (await holds(detection.requires, repo)) stacks.push(detection.stack);
    }
    claims.set(manifest.id, stacks);
  }
  return claims;
}

interface Supersession {
  readonly kept: Map<string, string[]>;
  readonly suppressed: Suppression[];
}

function applySupersession(
  packs: readonly LoadedPack[],
  claims: ReadonlyMap<string, readonly string[]>,
): Supersession {
  const byId = new Map(packs.map((p) => [p.manifest.id, p] as const));
  const owners = stackOwners(packs);
  const targetsOf = (id: string): string[] => {
    const supersedes = byId.get(id)?.manifest.supersedes ?? [];
    return supersedes.flatMap((stack) => owners.get(stack) ?? []);
  };
  const { order, unplaced } = placeInDependencyOrder([...byId.keys()], targetsOf);
  // The loader refuses supersedes cycles, so reaching this point with one is a broken invariant.
  if (unplaced.length > 0) {
    throw new Error(`supersession cycle reached the resolver: ${unplaced.join(', ')}`);
  }
  const kept = new Map<string, string[]>();
  const suppressed: Suppression[] = [];
  for (const id of [...order].reverse()) {
    const survivors: string[] = [];
    for (const stack of claims.get(id) ?? []) {
      const supersededBy = supersederOf(stack, kept, packs);
      if (supersededBy === undefined) survivors.push(stack);
      else suppressed.push({ stack, owner: id, supersededBy });
    }
    if (survivors.length > 0) kept.set(id, survivors);
  }
  suppressed.sort((a, b) => compareText(a.owner, b.owner) || compareText(a.stack, b.stack));
  return { kept, suppressed };
}

function supersederOf(
  stack: string,
  kept: ReadonlyMap<string, readonly string[]>,
  packs: readonly LoadedPack[],
): string | undefined {
  const live = packs.find((p) => kept.has(p.manifest.id) && p.manifest.supersedes.includes(stack));
  return live?.manifest.id;
}

async function holdingTools(pack: LoadedPack, repo: RepoView): Promise<string[]> {
  const tools: string[] = [];
  for (const tool of pack.manifest.tools) {
    if (await holds(tool.requires, repo)) tools.push(tool.id);
  }
  return tools;
}

function commandsFor(step: CommandStep, live: readonly Live[]): CommandContribution[] {
  const contributions: CommandContribution[] = [];
  for (const { pack, tools } of live) {
    const applicable = pack.manifest.commands[step].find(
      (command) => command.when === undefined || tools.includes(command.when),
    );
    if (applicable !== undefined) {
      contributions.push({ packId: pack.manifest.id, argv: [...applicable.argv] });
    }
  }
  return contributions;
}

function toDetected(live: Live): DetectedPack {
  const { manifest } = live.pack;
  return { packId: manifest.id, order: manifest.order, stacks: live.stacks, tools: live.tools };
}

function byComposition(a: LoadedPack, b: LoadedPack): number {
  return a.manifest.order - b.manifest.order || compareText(a.manifest.id, b.manifest.id);
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
