// packages/core/src/work/capabilities/pack-match.ts
//
// Which packs serve a repository: their declared stacks, and the yields_to step-aside rule.

import { holds, type RepoView } from '../../packs/evidence.js';
import type { SkillPack } from '../skill-packs.js';

export const MAX_SKILLS = 5;

/**
 * A pack serves the repository when a stack it declares (`pack.stacks`) was
 * detected. A pack that declares none matches by language. The Kit names no
 * technology here: what a pack serves is the pack's own data (ADR-0023 §4).
 */
export function packServes(pack: SkillPack, stacks: readonly string[]): boolean {
  if (pack.stacks.length > 0) return pack.stacks.some((s) => stacks.includes(s));
  // Whole stack-id segments only: language `c` must not match `javascript`.
  const language = pack.language;
  return language !== null && stacks.some((s) => s.split('-').includes(language));
}

/**
 * The packs that serve this repository after `pack.yields_to`: a pack on one
 * of its yield stacks steps aside unless its `unless` evidence holds here.
 * Evidence is read through the read-only, bounded RepoView of core/packs.
 */
export async function servingPacks(
  packs: readonly SkillPack[],
  stacks: readonly string[],
  repo: RepoView | null,
): Promise<SkillPack[]> {
  const out: SkillPack[] = [];
  for (const pack of packs) {
    if (!packServes(pack, stacks)) continue;
    const y = pack.yieldsTo;
    if (y === null || !y.stacks.some((s) => stacks.includes(s))) {
      out.push(pack);
      continue;
    }
    if (y.unless !== null && repo !== null && (await holds(y.unless, repo).catch(() => false))) {
      out.push(pack);
    }
  }
  return out;
}
