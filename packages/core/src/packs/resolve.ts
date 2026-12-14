// packages/core/src/packs/resolve.ts
//
// Turns a loaded pack set and a repository into what the kit needs: the stacks present, the tools present,
// and the command each lifecycle step runs. It is read-only and deterministic for a given repository. The
// order of work is fixed:
//   1. a pack's detection entries hold, which yields the stacks it claims in this repository;
//   2. a claim is suppressed when a live pack supersedes that stack. Superseders are processed before the
//      packs they supersede, so a superseder that is itself suppressed cannot suppress anything;
//   3. a pack that keeps at least one stack is live, and its tools are evaluated;
//   4. commands are chosen in one of two shapes. A composing pack runs its own commands followed by
//      those of the first other live stack. Otherwise only the primary stack, the first live stack in
//      composition order, contributes, and an exclusive tool that holds narrows it to the commands it gates.

import type { StackPackManifest } from '@agentic-sdlc-kit/contracts';
import { holds, type RepoView } from './evidence.js';
import { placeInDependencyOrder } from './graph.js';
import { stackOwners, type LoadedPack } from './pack-model.js';

export type CommandStep = 'test' | 'lint' | 'typecheck' | 'build';

type CommandEntry = StackPackManifest['commands']['test'][number];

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
  /** Every live stack, in composition order. The first one is the primary stack. */
  readonly stacks: readonly string[];
  /** Claims removed by a live superseder, sorted by owner then stack. */
  readonly suppressed: readonly Suppression[];
  readonly commands: Readonly<Record<CommandStep, readonly CommandContribution[]>>;
}

interface Live {
  readonly pack: LoadedPack;
  readonly stacks: readonly string[];
  readonly tools: readonly string[];
}

type Commands = ResolvedPacks['commands'];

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
    stacks: live.flatMap((l) => l.stacks),
    suppressed,
    commands: chooseCommands(live),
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

function chooseCommands(live: readonly Live[]): Commands {
  const composing = live.find((l) => l.pack.manifest.composes);
  if (composing !== undefined) return composedCommands(composing, live);
  const primary = live[0];
  return primary === undefined ? emptyCommands() : primaryCommands(primary);
}

/** A composing stack runs its own commands, then the first other live stack's, step by step. */
function composedCommands(composing: Live, live: readonly Live[]): Commands {
  const companion = live.find((l) => !l.pack.manifest.composes);
  const parts = companion === undefined ? [composing] : [composing, companion];
  return byStep((step) =>
    parts.flatMap((part) =>
      firstApplicable(part, ungated(part, part.pack.manifest.commands[step])),
    ),
  );
}

/**
 * Entries gated by an exclusive tool are the primary stack's override, such as `node --test` in place of
 * the normal test step. A composed pair never runs them, so the companion keeps its ordinary commands.
 */
function ungated(part: Live, entries: readonly CommandEntry[]): CommandEntry[] {
  const gates = new Set(part.pack.manifest.tools.filter((t) => t.exclusive).map((t) => t.id));
  return entries.filter((c) => c.when === undefined || !gates.has(c.when));
}

/** The primary stack runs its own commands; an exclusive tool that holds narrows them to what it gates. */
function primaryCommands(primary: Live): Commands {
  const { manifest } = primary.pack;
  const source = manifest.primaryCommands ?? manifest.commands;
  const exclusive = manifest.tools.find((t) => t.exclusive && primary.tools.includes(t.id));
  return byStep((step) => {
    const entries = source[step].filter((c) => exclusive === undefined || c.when === exclusive.id);
    return firstApplicable(primary, entries);
  });
}

/** One contribution per pack per step: the first entry whose `when` is absent or names a present tool. */
function firstApplicable(part: Live, entries: readonly CommandEntry[]): CommandContribution[] {
  const chosen = entries.find((c) => c.when === undefined || part.tools.includes(c.when));
  return chosen === undefined ? [] : [{ packId: part.pack.manifest.id, argv: [...chosen.argv] }];
}

function byStep(build: (step: CommandStep) => CommandContribution[]): Commands {
  return {
    test: build('test'),
    lint: build('lint'),
    typecheck: build('typecheck'),
    build: build('build'),
  };
}

function emptyCommands(): Commands {
  return byStep(() => []);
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
