// packages/core/src/learning/tuning-store/propose.ts
// Proposal creation: one proposal per open rule from an analysis, capped per cycle. Additive only:
// it never touches an existing proposal and never changes behaviour.

import {
  ok,
  type Result,
  type TuningAnalysis,
  type TuningProposal,
} from '@agentic-sdlc-kit/contracts';
import { readProposals, writeProposals } from './io.js';

export interface ProposeInput {
  readonly projectRoot: string;
  readonly analysis: TuningAnalysis;
  /** Cap on new proposals per cycle (cursor-kit: 3). */
  readonly maxNew?: number;
  readonly now?: Date;
  readonly env?: NodeJS.ProcessEnv;
}

type Finding = TuningAnalysis['findings'][number];

/**
 * Create proposals from an analysis's findings (agent-callable): one
 * proposal per open rule, capped. Additive only — never touches an
 * existing proposal and never changes behavior.
 */
export async function proposeTuning(
  input: ProposeInput,
): Promise<Result<{ created: TuningProposal[]; skipped: number }>> {
  const env = input.env ?? process.env;
  const existing = await readProposals(input.projectRoot, env);
  if (!existing.ok) return existing;
  const skip = openRules(existing.value);
  const cap = input.maxNew ?? 3;
  const now = (input.now ?? new Date()).toISOString();
  const day = now.slice(0, 10).replace(/-/g, '');

  const created: TuningProposal[] = [];
  for (const finding of input.analysis.findings) {
    if (skip.has(finding.rule) || created.length >= cap) continue;
    const id = allocateId(day, existing.value, created);
    created.push(proposalFrom(finding, id, now));
  }

  if (created.length > 0) {
    const written = await writeProposals(input.projectRoot, [...existing.value, ...created], env);
    if (!written.ok) return written;
  }
  return ok({ created, skipped: input.analysis.findings.length - created.length });
}

/** Rules that already have an open (proposed/applied) proposal — propose skips them. */
function openRules(proposals: ReadonlyArray<TuningProposal>): Set<string> {
  return new Set(
    proposals
      .filter((p) => p.status === 'proposed' || p.status === 'applied')
      .map((p) => p.rule),
  );
}

const idFor = (day: string, n: number): string => `T-${day}-${String(n).padStart(3, '0')}`;

/** The first `T-<day>-NNN` id not already taken by a stored or newly created proposal. */
function allocateId(
  day: string,
  existing: ReadonlyArray<TuningProposal>,
  created: ReadonlyArray<TuningProposal>,
): string {
  let n = existing.filter((p) => p.id.startsWith(`T-${day}`)).length + created.length + 1;
  let id = idFor(day, n);
  while (existing.some((p) => p.id === id) || created.some((p) => p.id === id)) {
    n += 1;
    id = idFor(day, n);
  }
  return id;
}

function proposalFrom(finding: Finding, id: string, now: string): TuningProposal {
  return {
    schemaVersion: 1,
    id,
    rule: finding.rule,
    title: finding.title,
    metric: finding.metric,
    severity: finding.severity,
    target: finding.target,
    action: finding.action,
    evidence: [...finding.evidence],
    status: 'proposed',
    createdAt: now,
  };
}
