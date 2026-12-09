// packages/core/src/packs/load.ts
//
// Pure pack-set loader. It receives manifest text the caller has already read, so it does no I/O and
// its result depends only on its inputs and the kit version. Refusals run in a fixed order, and each
// stage sees only the packs the earlier stages kept:
//   1. the manifest parses and matches the strict pack schema;
//   2. its id equals the directory it was read from;
//   3. its kit compatibility range admits this kit;
//   4. no id is declared by more than one manifest;
//   5. no stack or alias is claimed more than once;
//   6. every dependency is loaded, and refusals cascade to dependants;
//   7. the dependency graph has no cycle;
//   8. every supersedes target is a stack that another loaded pack declares.
// A conflict is refused rather than resolved, because no pack can say which claimant should win. A
// refused pack is excluded and reported; the rest of the set still loads.

import { parse as parseYaml } from 'yaml';
import { StackPackManifestSchema, type StackPackManifest } from '@agentic-sdlc-kit/contracts';
import { matchesKitRange } from './version-range.js';

export interface PackSource {
  /** The directory the manifest was read from. Its name must equal the manifest id. */
  readonly dirName: string;
  /** Where the manifest came from, for diagnostics. */
  readonly source: string;
  readonly text: string;
}

export interface LoadedPack {
  readonly source: string;
  readonly manifest: StackPackManifest;
}

export type PackRefusal =
  | 'unreadable'
  | 'symlink'
  | 'yaml-invalid'
  | 'schema-invalid'
  | 'id-mismatch'
  | 'kit-range-invalid'
  | 'kit-incompatible'
  | 'duplicate-pack-id'
  | 'stack-conflict'
  | 'unloadable-dependency'
  | 'dependency-cycle'
  | 'invalid-supersedes';

export interface PackDiagnostic {
  readonly source: string;
  readonly refusal: PackRefusal;
  readonly message: string;
}

export interface PackSetResult {
  /** Loaded packs sorted by id. Composition order belongs to the resolver, not to the loader. */
  readonly packs: readonly LoadedPack[];
  readonly diagnostics: readonly PackDiagnostic[];
}

type Judgement = Omit<PackDiagnostic, 'source'> | undefined;
type Stage = (packs: readonly LoadedPack[], out: PackDiagnostic[]) => LoadedPack[];

export function loadPackSet(sources: readonly PackSource[], kitVersion: string): PackSetResult {
  const diagnostics: PackDiagnostic[] = [];
  const decoded: LoadedPack[] = [];
  for (const src of [...sources].sort(bySource)) {
    const pack = parseSource(src, kitVersion, diagnostics);
    if (pack !== undefined) decoded.push(pack);
  }
  const stages: readonly Stage[] = [
    refuseDuplicateIds,
    refuseStackConflicts,
    refuseUnloadableDependencies,
    refuseDependencyCycles,
    refuseInvalidSupersedes,
  ];
  const kept = stages.reduce<readonly LoadedPack[]>(
    (live, stage) => stage(live, diagnostics),
    decoded,
  );
  return { packs: [...kept].sort(byId), diagnostics };
}

function parseSource(
  src: PackSource,
  kitVersion: string,
  out: PackDiagnostic[],
): LoadedPack | undefined {
  const decoded = decodeManifest(src, out);
  if (decoded === undefined) return undefined;
  return screen([decoded], out, (p) => judgeAdmission(src.dirName, p.manifest, kitVersion))[0];
}

function decodeManifest(src: PackSource, out: PackDiagnostic[]): LoadedPack | undefined {
  let raw: unknown;
  try {
    raw = parseYaml(src.text);
  } catch (error) {
    out.push({ source: src.source, refusal: 'yaml-invalid', message: errorText(error) });
    return undefined;
  }
  const result = StackPackManifestSchema.safeParse(raw);
  if (!result.success) {
    const message = describeIssues(result.error.issues);
    out.push({ source: src.source, refusal: 'schema-invalid', message });
    return undefined;
  }
  return { source: src.source, manifest: result.data };
}

function judgeAdmission(dirName: string, m: StackPackManifest, kitVersion: string): Judgement {
  if (m.id !== dirName) {
    return {
      refusal: 'id-mismatch',
      message: `directory "${dirName}" does not match id "${m.id}"`,
    };
  }
  const range = matchesKitRange(kitVersion, m.kitCompatibility);
  if (range === 'invalid') {
    const message = `kit version "${kitVersion}" or range "${m.kitCompatibility}" is not a valid comparator range`;
    return { refusal: 'kit-range-invalid', message };
  }
  if (range === 'mismatch') {
    return {
      refusal: 'kit-incompatible',
      message: `requires kit "${m.kitCompatibility}", kit is ${kitVersion}`,
    };
  }
  return undefined;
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
  const placed = placeable(packs);
  return screen(packs, out, (p) =>
    placed.has(p.manifest.id)
      ? undefined
      : { refusal: 'dependency-cycle', message: 'is in a dependency cycle or depends on one' },
  );
}

/** Kahn-style placement: a pack is placed once every dependency is placed. Unplaced packs are cyclic or downstream of one. */
function placeable(packs: readonly LoadedPack[]): Set<string> {
  const placed = new Set<string>();
  let grew: boolean;
  do {
    grew = false;
    for (const { manifest } of packs) {
      if (placed.has(manifest.id) || !manifest.dependsOn.every((id) => placed.has(id))) continue;
      placed.add(manifest.id);
      grew = true;
    }
  } while (grew);
  return placed;
}

function refuseInvalidSupersedes(
  packs: readonly LoadedPack[],
  out: PackDiagnostic[],
): LoadedPack[] {
  // Stack conflicts were refused in an earlier stage, so each surviving stack has exactly one claimant.
  const owner = new Map<string, string>();
  for (const { manifest } of packs) {
    for (const stack of manifest.stacks) owner.set(stack, manifest.id);
  }
  return screen(packs, out, (p) => {
    const invalid = p.manifest.supersedes.filter((stack) => {
      const declaredBy = owner.get(stack);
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

function screen(
  packs: readonly LoadedPack[],
  out: PackDiagnostic[],
  judge: (pack: LoadedPack) => Judgement,
): LoadedPack[] {
  return packs.filter((pack) => {
    const verdict = judge(pack);
    if (verdict !== undefined) out.push({ source: pack.source, ...verdict });
    return verdict === undefined;
  });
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

interface Issue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

function describeIssues(issues: readonly Issue[]): string {
  return issues
    .map((i) => `${i.path.map((p) => String(p)).join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
