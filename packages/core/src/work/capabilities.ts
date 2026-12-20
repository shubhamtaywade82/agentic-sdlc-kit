// packages/core/src/work/capabilities.ts
//
// Capability resolution for a route (ADR-0052): which pack skills, Kit
// commands and ecosystem components apply to this kind of work on this
// stack. Deterministic ranking over manifest data; the minimum useful set
// (at most MAX_SKILLS skills), never every skill a pack ships. A capability
// that is known but not installed is listed as unavailable, never dropped.

import type {
  CapabilityRef,
  EcosystemStatus,
  WorkKind,
  WorkKindScore,
} from '@agentic-sdlc-kit/contracts';
import { holds, type RepoView } from '../packs/evidence.js';
import type { PackSkill, SkillPack } from './skill-packs.js';

export const MAX_SKILLS = 5;
const MIN_SKILL_SCORE = 2;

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

/** The words of a skill name, lower-cased: request words are lower-cased, and manifests are not normalised. */
function nameWords(name: string): string[] {
  return name.toLowerCase().split('-');
}

/** Pack-wide facts that make a match more or less telling, computed once per pack. */
interface PackStats {
  /** Name words most skills share (the pack's prefix): they say nothing about the subject. */
  readonly sharedWords: ReadonlySet<string>;
  /** How many skills list each single-word trigger. */
  readonly wordTriggerCounts: ReadonlyMap<string, number>;
}

function packStats(pack: SkillPack): PackStats {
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

function words(text: string): Set<string> {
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

interface Scored {
  readonly pack: string;
  readonly skill: string;
  readonly score: number;
  readonly reason: string;
}

/** The request, prepared once for scoring every skill. */
interface RequestView {
  readonly text: string;
  readonly lower: string;
  readonly words: ReadonlySet<string>;
  readonly kinds: readonly WorkKindScore[];
}

function scoreSkill(pack: SkillPack, skill: PackSkill, req: RequestView, stats: PackStats): Scored {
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
function seamSkills(req: RequestView, serving: readonly SkillPack[]): CapabilityRef[] {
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

/**
 * The ranked skills for this request, capped, plus seam skills at a stack boundary.
 * Synchronous and pure: it applies `pack.stacks` (packServes) but not `pack.yields_to`, whose
 * evidence needs the repository. Pass the packs `servingPacks` returned, as `routeWork` does.
 */
export function selectSkills(
  packs: readonly SkillPack[],
  input: {
    readonly text: string;
    readonly stacks: readonly string[];
    readonly kinds: readonly WorkKindScore[];
  },
): CapabilityRef[] {
  const req: RequestView = {
    text: input.text,
    lower: input.text.toLowerCase(),
    words: words(input.text),
    kinds: input.kinds,
  };
  const serving = packs.filter((p) => packServes(p, input.stacks));
  const ranked = serving
    .flatMap((pack) => {
      const stats = packStats(pack);
      return pack.skills.map((skill) => scoreSkill(pack, skill, req, stats));
    })
    .filter((s) => s.score >= MIN_SKILL_SCORE)
    .sort((a, b) => b.score - a.score || a.skill.localeCompare(b.skill))
    .slice(0, MAX_SKILLS);
  const chosen: CapabilityRef[] = ranked.map((s) => ({
    id: `${s.pack}/${s.skill}`,
    source: 'skill-pack',
    kind: 'skill',
    reason: s.reason,
    available: true,
  }));
  const seen = new Set(chosen.map((c) => c.id));
  const seams = seamSkills(req, serving).filter((c) => {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  return [...chosen, ...seams];
}

/** Kit commands that carry a kind of work; the Kit is the caller, so they are available. */
const KIT_COMMANDS: Partial<Record<WorkKind, readonly [string, string]>> = {
  feature: ['kit/feature', 'governed TDD run: kit feature <id> start, then kit next'],
  fix: ['kit/fix', 'governed regression-first run: kit fix <issue-id> start, then kit next'],
  review: ['kit/review', 'evidence-gated review: kit review start'],
  design: ['kit/validate-plan', 'checks a plan: schema, DAG, task references'],
  optimize: ['kit/verify', 'profile checks before and after the change'],
  refactor: ['kit/verify', 'profile checks after each structural step'],
  'ci-fix': ['kit/verify', 'reproduce the CI checks locally'],
};

const CODE_INTELLIGENCE_KINDS: ReadonlySet<WorkKind> = new Set<WorkKind>([
  'explore',
  'explain',
  'architecture-review',
  'debug',
  'refactor',
  'extend',
  'fix',
  'review',
  'design',
  'migrate',
]);

function present(ecosystem: EcosystemStatus | undefined, id: string): boolean {
  return ecosystem?.components.some((c) => c.id === id && c.present) ?? false;
}

/** Kit commands and ecosystem components for the route's kinds, with what is missing. */
export function platformCapabilities(
  kinds: readonly WorkKindScore[],
  ecosystem: EcosystemStatus | undefined,
): { capabilities: CapabilityRef[]; limitations: string[] } {
  const capabilities: CapabilityRef[] = [];
  const limitations: string[] = [];
  const ids = new Set<string>();
  const add = (ref: CapabilityRef): void => {
    if (ids.has(ref.id)) return;
    ids.add(ref.id);
    capabilities.push(ref);
  };
  for (const { kind } of kinds) {
    const cmd = KIT_COMMANDS[kind];
    if (cmd) add({ id: cmd[0], source: 'kit', kind: 'command', reason: cmd[1], available: true });
  }
  if (kinds.some((k) => CODE_INTELLIGENCE_KINDS.has(k.kind))) {
    const available = present(ecosystem, 'code-intelligence');
    add({
      id: 'kit/code-intelligence',
      source: 'kit',
      kind: 'tool',
      reason: 'kit_code_* tools: callers, execution paths and impact',
      available,
    });
    if (!available)
      limitations.push(
        'No code-intelligence provider is linked: trace with search and reading instead.',
      );
  }
  if (kinds.some((k) => k.kind === 'review' || k.kind === 'ci-fix')) {
    add({
      id: 'ecosystem/ci-agent',
      source: 'ecosystem',
      kind: 'tool',
      reason: 'PR review and CI failure diagnosis',
      available: present(ecosystem, 'ci-agent'),
    });
  }
  if (kinds.some((k) => k.kind === 'release')) {
    add({
      id: 'ecosystem/npm-release-kit',
      source: 'ecosystem',
      kind: 'workflow',
      reason: 'release authority for npm packages: build, publish, provenance',
      available: present(ecosystem, 'npm-release-kit'),
    });
  }
  limitations.push(
    'Shared memory (agent-memory-kit) is not integrated yet (MEM-018, MEM-019 open): nothing is recalled across sessions.',
  );
  return { capabilities, limitations };
}
