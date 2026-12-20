// packages/core/src/work/capabilities/select.ts
//
// Ranks the skills for a request and adds the seam skills at a stack boundary.

import type { CapabilityRef, WorkKindScore } from '@agentic-sdlc-kit/contracts';
import type { SkillPack } from '../skill-packs.js';
import { MAX_SKILLS, packServes } from './pack-match.js';
import { packStats, scoreSkill, words, type RequestView, type Scored } from './scoring.js';
import { seamSkills } from './seams.js';

const MIN_SKILL_SCORE = 2;

interface SelectInput {
  readonly text: string;
  readonly stacks: readonly string[];
  readonly kinds: readonly WorkKindScore[];
}

/** The request, prepared once for scoring every skill. */
function requestView(input: SelectInput): RequestView {
  return {
    text: input.text,
    lower: input.text.toLowerCase(),
    words: words(input.text),
    kinds: input.kinds,
  };
}

/** The best-scoring skills across the serving packs: at least MIN_SKILL_SCORE, capped at MAX_SKILLS. */
function rankSkills(serving: readonly SkillPack[], req: RequestView): Scored[] {
  return serving
    .flatMap((pack) => {
      const stats = packStats(pack);
      return pack.skills.map((skill) => scoreSkill(pack, skill, req, stats));
    })
    .filter((s) => s.score >= MIN_SKILL_SCORE)
    .sort((a, b) => b.score - a.score || a.skill.localeCompare(b.skill))
    .slice(0, MAX_SKILLS);
}

function skillRef(s: Scored): CapabilityRef {
  return {
    id: `${s.pack}/${s.skill}`,
    source: 'skill-pack',
    kind: 'skill',
    reason: s.reason,
    available: true,
  };
}

/**
 * The ranked skills for this request, capped, plus seam skills at a stack boundary.
 * Synchronous and pure: it applies `pack.stacks` (packServes) but not `pack.yields_to`, whose
 * evidence needs the repository. Pass the packs `servingPacks` returned, as `routeWork` does.
 */
export function selectSkills(packs: readonly SkillPack[], input: SelectInput): CapabilityRef[] {
  const req = requestView(input);
  const serving = packs.filter((p) => packServes(p, input.stacks));
  const chosen = rankSkills(serving, req).map(skillRef);
  const seen = new Set(chosen.map((c) => c.id));
  const seams = seamSkills(req, serving).filter((c) => {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  return [...chosen, ...seams];
}
