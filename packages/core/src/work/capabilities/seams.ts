// packages/core/src/work/capabilities/seams.ts
//
// Seam skills: at a boundary between two packs that both serve the repository, the skills that
// connect them, loaded only when the request names a side of that boundary.

import type { CapabilityRef } from '@agentic-sdlc-kit/contracts';
import type { SkillPack } from '../skill-packs.js';
import { nameWords, packStats, type PackStats, type RequestView } from './scoring.js';

const BOUNDARY =
  /\b(api|endpoint|client|server|integration|contract|payload|csrf|cors|json|fetch)\b/i;

/**
 * Words in a seam skill's name that say which side it connects to: not the
 * owning pack's shared prefix and not the generic `integration`. `react` in
 * a server pack's `...-react-integration` names the other side.
 */
function sideWords(qualified: string, stats: ReadonlyMap<string, PackStats>): string[] {
  const [pack, skill] = qualified.split('/');
  const shared = stats.get(pack ?? '')?.sharedWords ?? new Set<string>();
  return nameWords(skill ?? '').filter(
    (w) => w.length >= 4 && w !== 'integration' && !shared.has(w),
  );
}

/**
 * At a boundary between two packs that both serve the repository, load both
 * seam skills — but only for a seam the request names: a boundary word and a
 * word naming one side of that seam must both appear.
 */
export function seamSkills(req: RequestView, serving: readonly SkillPack[]): CapabilityRef[] {
  if (!BOUNDARY.test(req.text)) return [];
  const names = new Set(serving.map((p) => p.name));
  const stats = new Map(serving.map((p) => [p.name, packStats(p)] as const));
  const installed = new Set(serving.flatMap((p) => p.skills.map((s) => `${p.name}/${s.name}`)));
  const named = (id: string): boolean => sideWords(id, stats).some((w) => req.words.has(w));
  return serving
    .flatMap((p) => p.seams)
    .filter((seam) => names.has(seam.companionPack))
    .filter((seam) => named(seam.skill) || named(seam.companionSkill))
    .flatMap((seam) => [seam.skill, seam.companionSkill])
    .map((id) => ({
      id,
      source: 'skill-pack' as const,
      kind: 'skill' as const,
      reason: 'cross-pack boundary named in the request: load both seam skills',
      available: installed.has(id),
    }));
}
