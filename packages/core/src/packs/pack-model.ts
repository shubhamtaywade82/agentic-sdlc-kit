// packages/core/src/packs/pack-model.ts
//
// The vocabulary shared by pack admission, pack-set loading and resolution: what a source is, what a
// loaded pack is, and how a refusal is reported. Refusals are data, so a caller can show every one at once
// instead of stopping at the first.

import type { ProfilePack, StackPackManifest } from '@agentic-sdlc-kit/contracts';

export interface PackSource {
  /** The directory the manifest was read from. Its name must equal the manifest id. */
  readonly dirName: string;
  /** Where the manifest came from, for diagnostics. */
  readonly source: string;
  readonly text: string;
  /** Optional profile.json text read beside pack.yml. */
  readonly profileText?: string;
  readonly profileSource?: string;
}

export interface LoadedPack {
  readonly source: string;
  readonly manifest: StackPackManifest;
  /** Optional CT-05 ProfilePack data, read from profile.json beside pack.yml. */
  readonly profile?: ProfilePack;
}

export type PackRefusal =
  | 'unreadable'
  | 'symlink'
  | 'yaml-invalid'
  | 'json-invalid'
  | 'schema-invalid'
  | 'id-mismatch'
  | 'kit-range-invalid'
  | 'kit-incompatible'
  | 'undeclared-stack'
  | 'unknown-tool'
  | 'duplicate-pack-id'
  | 'stack-conflict'
  | 'unloadable-dependency'
  | 'dependency-cycle'
  | 'invalid-supersedes'
  | 'supersedes-cycle'
  | 'not-a-directory'
  | 'too-large'
  | 'lock-invalid'
  | 'pack-missing'
  | 'digest-mismatch'
  | 'unlocked-pack';

export interface PackDiagnostic {
  readonly source: string;
  readonly refusal: PackRefusal;
  readonly message: string;
}

/** A judge's refusal of one pack, or undefined when the pack passes. */
export type Judgement = Omit<PackDiagnostic, 'source'> | undefined;

/** Keeps the packs the judge admits, and records each refusal against the pack's source. */
export function screen(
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

/**
 * Stack ids mapped to the pack that declares them. Only meaningful once stack conflicts have been refused,
 * because a stack claimed twice has no single owner.
 */
export function stackOwners(packs: readonly LoadedPack[]): Map<string, string> {
  const owners = new Map<string, string>();
  for (const { manifest } of packs) {
    for (const stack of manifest.stacks) owners.set(stack, manifest.id);
  }
  return owners;
}
