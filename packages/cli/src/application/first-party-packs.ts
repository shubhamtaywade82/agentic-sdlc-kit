// packages/cli/src/application/first-party-packs.ts
//
// The consumption path for the packs shipped inside the CLI package (ADR-0045): load them through
// the same loader as any external pack, resolve their detection evidence against a repository, and
// hand the caller the packs that are live here. This module holds no technology of its own — a
// pack's stack knowledge is pack data — and every refusal the loader reports is surfaced, never
// dropped: a diagnostic means the pack directory is broken and the caller must say so.

import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createRepoView,
  loadPackSet,
  readInstalledPacks,
  readPackDirectory,
  resolvePacks,
  type LoadedPack,
  type PackDiagnostic,
  type ResolvedPacks,
} from '@agentic-sdlc-kit/core';

import { VERSION } from './version.js';

/**
 * The directory of shipped packs. It resolves identically from src/ (tsx, dev) and dist/ (npm
 * install): packages/cli/packs in both cases, two levels up from this file's compiled location.
 */
export const SHIPPED_PACK_DIR: string = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'packs',
);

export interface PackLoad {
  /** Every pack that loaded, detected or not: shipped packs plus verified installed packs. */
  readonly packs: readonly LoadedPack[];
  readonly resolved: ResolvedPacks;
  /**
   * Loader refusals and diagnostics, from the shipped directory and from `.ai-kit/packs`. Non-empty means a
   * pack directory is broken or a pinned pack no longer matches its digest; the caller must say so.
   */
  readonly diagnostics: readonly PackDiagnostic[];
}

/**
 * Loads the shipped packs and the project's installed packs, then resolves them against the repository at
 * `root`. An installed pack enters the set only when its bytes match the digest its lock entry pins; any other
 * installed pack is reported in `diagnostics` and loads nothing.
 */
export async function loadPacks(root: string): Promise<PackLoad> {
  const shipped = await readPackDirectory(SHIPPED_PACK_DIR);
  const installed = await readInstalledPacks(root);
  const loaded = loadPackSet([...shipped.sources, ...installed.sources], VERSION);
  // createRepoView requires a realpath: a symlinked root would match nothing, because resolved
  // paths would not start with the unresolved root (macOS tempdirs are symlinked this way, and
  // so are user checkouts under symlinked paths). A root that does not exist resolves to itself
  // and matches nothing, which is the correct answer for it.
  const realRoot = await fs.realpath(root).catch(() => root);
  const resolved = await resolvePacks(loaded.packs, createRepoView(realRoot));
  const diagnostics = [
    ...shipped.diagnostics,
    ...installed.diagnostics,
    ...loaded.diagnostics,
  ];
  return { packs: loaded.packs, resolved, diagnostics };
}

/** The packs whose detection evidence holds in this repository. */
export function livePacks(load: PackLoad): readonly LoadedPack[] {
  const liveIds = new Set(load.resolved.detected.map((d) => d.packId));
  return load.packs.filter((p) => liveIds.has(p.manifest.id));
}

/** Formats loader diagnostics for a user-facing refusal message. */
export function describeDiagnostics(diagnostics: readonly PackDiagnostic[]): string {
  return diagnostics
    .map((d: PackDiagnostic) => `${d.source}: ${d.refusal}: ${d.message}`)
    .join('; ');
}
