// packages/core/src/work/capabilities/scoring.ts
//
// Scores one skill against one request: trigger phrases and words, name words, and the work kind it serves.

import type { WorkKindScore } from '@agentic-sdlc-kit/contracts';
import type { PackSkill, SkillPack } from '../skill-packs.js';

/** The words of a skill name, lower-cased: request words are lower-cased, and manifests are not normalised. */
export function nameWords(name: string): string[] {
  return name.toLowerCase().split('-');
}

/** Pack-wide facts that make a match more or less telling, computed once per pack. */
export interface PackStats {
  /** Name words most skills share (the pack's prefix): they say nothing about the subject. */
  readonly sharedWords: ReadonlySet<string>;
  /** How many skills list each single-word trigger. */
  readonly wordTriggerCounts: ReadonlyMap<string, number>;
}

export function packStats(pack: SkillPack): PackStats {
  const names = new Map<string, number>();
  const triggers = new Map<string, number>();
  for (const skill of pack.skills) {
    for (const w of new Set(nameWords(skill.name))) names.set(w, (names.get(w) ?? 0) + 1);
    for (const t of new Set(skill.triggers.map((x) => x.trim().toLowerCase()))) {
      if (!/\s/.test(t)) triggers.set(t, (triggers.get(t) ?? 0) + 1);
    }
  }
  const common = Math.max(3, pack.skills.length / 4);
  return {
    sharedWords: new Set([...names].filter(([, n]) => n >= common).map(([w]) => w)),
    wordTriggerCounts: triggers,
  };
}

export function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z][a-z0-9+]{3,}/g) ?? []);
}

/** An all-caps trigger (`EXPLAIN`, `CSRF`) is a keyword: it must match case-sensitively, not the verb "explain". */
function isKeyword(trigger: string): boolean {
  return /[A-Z]/.test(trigger) && trigger === trigger.toUpperCase();
}

function triggerHits(skill: PackSkill, text: string, lower: string): string[] {
  return skill.triggers.filter((t) => {
    const phrase = t.trim();
    if (phrase.length < 3) return false;
    const keyword = isKeyword(phrase);
    const escaped = (keyword ? phrase : phrase.toLowerCase()).replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
    return new RegExp(`(^|[^A-Za-z0-9])${escaped}([^A-Za-z0-9]|$)`).test(keyword ? text : lower);
  });
}

/**
 * A phrase is specific. A single word is as telling as it is rare in the
 * pack: a word only one skill lists counts like a phrase, a word several
 * skills list counts a fraction, so one generic word does not select a skill.
 */
function triggerWeight(trigger: string, stats: PackStats): number {
  const t = trigger.trim().toLowerCase();
  if (/\s/.test(t)) return 2;
  return 2 / (stats.wordTriggerCounts.get(t) ?? 1);
}

export interface Scored {
  readonly pack: string;
  readonly skill: string;
  readonly score: number;
  readonly reason: string;
}

/** The request, prepared once for scoring every skill. */
export interface RequestView {
  readonly text: string;
  readonly lower: string;
  readonly words: ReadonlySet<string>;
  readonly kinds: readonly WorkKindScore[];
}

export function scoreSkill(pack: SkillPack, skill: PackSkill, req: RequestView, stats: PackStats): Scored {
  const { kinds } = req;
  const hits = triggerHits(skill, req.text, req.lower).slice(0, 3);
  const nameHits = nameWords(skill.name).filter(
    (w) => w.length >= 4 && !stats.sharedWords.has(w) && req.words.has(w),
  );
  const kindHit = kinds.findIndex((k) => skill.workKinds.includes(k.kind));
  const kindScore = kindHit === -1 ? 0 : kindHit === 0 ? 3 : 1.5;
  const reasons = [
    ...hits.map((h) => `trigger "${h}"`),
    ...(nameHits.length > 0 ? [`name ${nameHits.join(', ')}`] : []),
    ...(kindHit === -1 ? [] : [`serves ${kinds[kindHit]!.kind}`]),
  ];
  return {
    pack: pack.name,
    skill: skill.name,
    score: hits.reduce((sum, h) => sum + triggerWeight(h, stats), 0) + nameHits.length + kindScore,
    reason: reasons.join('; '),
  };
}
