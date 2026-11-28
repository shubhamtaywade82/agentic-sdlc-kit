// packages/core/src/onboard/proposals.ts
//
// Plans the proposed rules for `kit onboard` (ADR-0023 §7). Pure: decides
// which candidates need a new rule, which already have one, and which
// proposals are stale. Performs no I/O.
//
// Each proposal is status `proposed`, mode `off`, check `guidance-only`. It
// is stored for review and affects nothing until a person changes its mode.

import {
  EngineeringRuleSchema,
  type CandidateStandard,
  type DeclaredSourceKind,
  type EngineeringRule,
} from '@agentic-sdlc-kit/contracts';
import type { LoadedRule } from '../constitution/rule-loader.js';

export const RULE_AREA_BY_KIND: Readonly<Record<DeclaredSourceKind, string | null>> = {
  'agent-instruction': 'ONB-AGENT',
  'lint-config': 'ONB-LINT',
  'formatter-config': 'ONB-FORMAT',
  'type-config': 'ONB-TYPES',
  'tooling-config': 'ONB-TOOLING',
  ownership: null,
};

const MAX_TITLE = 120;
const OWNER_PLACEHOLDER = 'unassigned';

export interface PlannedRule {
  readonly candidateId: string;
  readonly rule: EngineeringRule;
}

export interface ProposalPlan {
  readonly toWrite: PlannedRule[];
  readonly alreadyProposed: string[];
  readonly staleProposals: string[];
}

/**
 * A short title for a proposal. Prefers the first sentence, then cuts at a word boundary, so a
 * title never ends mid-word. The full statement is kept unchanged in `statement`.
 */
export function titleFor(statement: string, max: number): string {
  const firstSentence = statement.split(/(?<=[.!?])\s/)[0] ?? statement;
  if (firstSentence.length <= max) return firstSentence.replace(/[.!?]$/, '');
  // Cut at the last space that fits, so the title never ends mid-word. An overlong first word is
  // cut hard, which is rare and still marked with the ellipsis.
  const window = firstSentence.slice(0, max - 1);
  const space = window.lastIndexOf(' ');
  const kept = space > 0 ? window.slice(0, space) : window;
  return `${kept.replace(/[\s,;:]+$/, '')}…`;
}

/** Next free id in an area: ONB-AGENT-001, ONB-AGENT-002, ... */
export function nextRuleId(area: string, taken: ReadonlySet<string>): string {
  let max = 0;
  const pattern = new RegExp(`^${area}-(\\d{3})$`);
  for (const id of taken) {
    const m = pattern.exec(id);
    if (m?.[1] !== undefined) max = Math.max(max, Number(m[1]));
  }
  return `${area}-${String(max + 1).padStart(3, '0')}`;
}

function proposalFor(candidate: CandidateStandard, id: string): EngineeringRule {
  const at = candidate.source.line !== undefined ? `:${candidate.source.line}` : '';
  return EngineeringRuleSchema.parse({
    schemaVersion: 1,
    id,
    title: titleFor(candidate.statement, MAX_TITLE),
    statement: candidate.statement,
    rationale: `Declared verbatim in ${candidate.source.path}${at}. Proposed by kit onboard; review before changing mode.`,
    scope: { paths: ['**/*'] },
    status: 'proposed',
    mode: 'off',
    check: { kind: 'guidance-only' },
    source: 'declared',
    confidence: 1,
    owner: OWNER_PLACEHOLDER,
    origin: {
      candidateId: candidate.id,
      path: candidate.source.path,
      ...(candidate.source.line !== undefined ? { line: candidate.source.line } : {}),
    },
  });
}

export function planProposals(
  candidates: readonly CandidateStandard[],
  existing: readonly LoadedRule[],
): ProposalPlan {
  const byCandidate = new Map<string, string>();
  const taken = new Set<string>();
  for (const { rule } of existing) {
    taken.add(rule.id);
    if (rule.origin !== undefined) byCandidate.set(rule.origin.candidateId, rule.id);
  }

  const toWrite: PlannedRule[] = [];
  const alreadyProposed: string[] = [];
  const wanted = new Set<string>();
  for (const candidate of candidates) {
    const area = RULE_AREA_BY_KIND[candidate.kind];
    if (area === null || wanted.has(candidate.id)) continue;
    wanted.add(candidate.id);
    const existingId = byCandidate.get(candidate.id);
    if (existingId !== undefined) {
      alreadyProposed.push(existingId);
      continue;
    }
    const id = nextRuleId(area, taken);
    taken.add(id);
    toWrite.push({ candidateId: candidate.id, rule: proposalFor(candidate, id) });
  }

  const staleProposals = existing
    .filter(({ rule }) => rule.origin !== undefined && !wanted.has(rule.origin.candidateId))
    .map(({ rule }) => rule.id)
    .sort();
  return { toWrite, alreadyProposed: alreadyProposed.sort(), staleProposals };
}
