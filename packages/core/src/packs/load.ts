// packages/core/src/packs/load.ts
//
// Pure pack-set loader. It receives manifest text the caller has already read, so it does no I/O, and its
// result depends only on its inputs and the kit version. Each manifest is admitted on its own (admit.ts),
// then the set is checked for conflicts. The set stages run in a fixed order, and each sees only the packs
// the earlier stages kept:
//   1. no id is declared by more than one manifest;
//   2. no stack or alias is claimed more than once;
//   3. every dependency is loaded, and a refusal cascades to every dependant;
//   4. the dependency graph has no cycle;
//   5. every supersedes target is a stack another loaded pack declares;
//   6. the supersedes graph has no cycle.
// A conflict is refused rather than resolved, because no pack can say which claimant should win. A refused
// pack is excluded and reported; the rest of the set still loads.

import { admitSource } from './admit.js';
import { placeInDependencyOrder } from './graph.js';
import {
  screen,
  stackOwners,
  type Judgement,
  type LoadedPack,
  type PackDiagnostic,
  type PackRefusal,
  type PackSource,
} from './pack-model.js';
import type { StackPackManifest } from '@agentic-sdlc-kit/contracts';

export type { LoadedPack, PackDiagnostic, PackRefusal, PackSource } from './pack-model.js';

export interface PackSetResult {
  /** Loaded packs sorted by id. Composition order belongs to the resolver, not to the loader. */
  readonly packs: readonly LoadedPack[];
  readonly diagnostics: readonly PackDiagnostic[];
}

type Stage = (packs: readonly LoadedPack[], out: PackDiagnostic[]) => LoadedPack[];

export function loadPackSet(sources: readonly PackSource[], kitVersion: string): PackSetResult {
  const diagnostics: PackDiagnostic[] = [];
  const admitted: LoadedPack[] = [];
  for (const src of [...sources].sort(bySource)) {
    const pack = admitSource(src, kitVersion, diagnostics);
    if (pack !== undefined) admitted.push(pack);
  }
  const stages: readonly Stage[] = [
    refuseDuplicateIds,
    refuseStackConflicts,
    refuseUnloadableDependencies,
    refuseDependencyCycles,
    refuseInvalidSupersedes,
    refuseSupersedesCycles,
  ];
  const kept = stages.reduce<readonly LoadedPack[]>(
    (live, stage) => stage(live, diagnostics),
    admitted,
  );
  return { packs: [...kept].sort(byId), diagnostics };
}

function refuseDuplicateIds(packs: readonly LoadedPack[], out: PackDiagnostic[]): LoadedPack[] {
  const counts = countBy(packs, (p) => p.manifest.id);
  return screen(packs, out, (p) =>
    (counts.get(p.manifest.id) ?? 0) > 1
      ? {
          refusal: 'duplicate-pack-id',
          message: `id "${p.manifest.id}" is declared by more than one manifest`,
        }
      : undefined,
  );
}

function refuseStackConflicts(packs: readonly LoadedPack[], out: PackDiagnostic[]): LoadedPack[] {
  const claims = countBy(packs.flatMap(claimsOf), (id) => id);
  return screen(packs, out, (p) => {
    const clashing = [...new Set(claimsOf(p).filter((id) => (claims.get(id) ?? 0) > 1))];
    return clashing.length === 0
      ? undefined
      : {
          refusal: 'stack-conflict',
          message: `stack or alias "${clashing.join('", "')}" is claimed more than once`,
        };
  });
}

function refuseUnloadableDependencies(
  packs: readonly LoadedPack[],
  out: PackDiagnostic[],
): LoadedPack[] {
  // Each pass can strand more dependants, so repeat until a pass removes nothing.
  let live = packs;
  let kept = screen(live, out, missingDependencyJudge(live));
  while (kept.length < live.length) {
    live = kept;
    kept = screen(live, out, missingDependencyJudge(live));
  }
  return kept;
}

function missingDependencyJudge(packs: readonly LoadedPack[]): (p: LoadedPack) => Judgement {
  const loaded = new Set(packs.map((p) => p.manifest.id));
  return (p) => {
    const missing = p.manifest.dependsOn.filter((id) => !loaded.has(id));
    return missing.length === 0
      ? undefined
      : {
          refusal: 'unloadable-dependency',
          message: `depends on "${missing.join('", "')}", which is absent or was refused`,
        };
  };
}

function refuseDependencyCycles(packs: readonly LoadedPack[], out: PackDiagnostic[]): LoadedPack[] {
  const byId = manifestsById(packs);
  const { unplaced } = placeInDependencyOrder([...byId.keys()], (id) => {
    return byId.get(id)?.dependsOn ?? [];
  });
  const message = 'is in a dependency cycle or depends on one';
  return refuseUnplaced(packs, out, unplaced, 'dependency-cycle', message);
}

function refuseInvalidSupersedes(
  packs: readonly LoadedPack[],
  out: PackDiagnostic[],
): LoadedPack[] {
  const owners = stackOwners(packs);
  return screen(packs, out, (p) => {
    const invalid = p.manifest.supersedes.filter((stack) => {
      const declaredBy = owners.get(stack);
      return declaredBy === undefined || declaredBy === p.manifest.id;
    });
    return invalid.length === 0
      ? undefined
      : {
          refusal: 'invalid-supersedes',
          message: `supersedes "${invalid.join('", "')}", which no other loaded pack declares`,
        };
  });
}

function refuseSupersedesCycles(packs: readonly LoadedPack[], out: PackDiagnostic[]): LoadedPack[] {
  const byId = manifestsById(packs);
  const owners = stackOwners(packs);
  const { unplaced } = placeInDependencyOrder([...byId.keys()], (id) => {
    const supersedes = byId.get(id)?.supersedes ?? [];
    return supersedes.flatMap((stack) => owners.get(stack) ?? []);
  });
  const message = 'supersedes a pack in a cycle of supersession';
  return refuseUnplaced(packs, out, unplaced, 'supersedes-cycle', message);
}

function refuseUnplaced(
  packs: readonly LoadedPack[],
  out: PackDiagnostic[],
  unplaced: readonly string[],
  refusal: PackRefusal,
  message: string,
): LoadedPack[] {
  const stuck = new Set(unplaced);
  return screen(packs, out, (p) => (stuck.has(p.manifest.id) ? { refusal, message } : undefined));
}

function manifestsById(packs: readonly LoadedPack[]): Map<string, StackPackManifest> {
  return new Map(packs.map((p): [string, StackPackManifest] => [p.manifest.id, p.manifest]));
}

function claimsOf(pack: LoadedPack): string[] {
  return [...pack.manifest.stacks, ...pack.manifest.aliases];
}

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function bySource(a: PackSource, b: PackSource): number {
  return compareText(a.source, b.source) || compareText(a.text, b.text);
}

function byId(a: LoadedPack, b: LoadedPack): number {
  return compareText(a.manifest.id, b.manifest.id);
}
