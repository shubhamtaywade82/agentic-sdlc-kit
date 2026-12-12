// packages/core/src/learning/tuning-store.ts
//
// PORT-7 (ADR-0039): the tuning proposal store. One JSON file under
// the state root (.ai-kit/state/tuning/proposals.json), one proposal
// per open rule, every state transition human-only and journaled
// (tuning.applied/rejected/kept/reverted) — the same trust model as
// PORT-6's trail: a proposal never changes behavior until a human
// applies it, and the decision is tamper-evident.
//
// Rules of the loop (cursor-kit tune.py, ported):
//   - one APPLIED change at a time (maxConcurrent=1) so an effect can
//     be attributed; apply refuses while another is applied;
//   - apply requires --ref (the PR/commit where the human made the
//     change) and snapshots the baseline metrics at apply time;
//   - evaluate compares the baseline against runs completed AFTER
//     apply on the proposal's metric, and the quality guardrails
//     (first-pass drop, review-loop increase) can veto an improvement
//     as 'regressed quality';
//   - keep requires a usable evaluation (or --force); revert closes
//     the proposal — the ledger is append-only history, never edited.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  err,
  ok,
  type Result,
  type TuningAnalysis,
  type TuningProposal,
  type TuningProposalStatus,
} from '@agentic-sdlc-kit/contracts';
import { DEFAULT_TUNING_GUARDRAILS, METRIC_DIRECTION } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';
import { appendJournalEvent } from '../workflows/journal.js';
import { analyzeTuning } from './tuning-analyzer.js';

/** The journal chain that records tuning decisions. */
export const TUNING_JOURNAL_CHAIN = 'kit-tuning';

export function tuningProposalsPath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'tuning', 'proposals.json');
}

export async function readTuningProposals(
  projectRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<TuningProposal[]>> {
  return readProposals(projectRoot, env);
}

async function readProposals(projectRoot: string, env: NodeJS.ProcessEnv): Promise<Result<TuningProposal[]>> {
  const file = tuningProposalsPath(projectRoot, env);
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return ok([]);
    return err(Errors.internal('cannot read the tuning proposals file', { file }, cause));
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    return err(Errors.contractInvalid('the tuning proposals file is not valid JSON', { file }, cause));
  }
  if (!Array.isArray(json)) {
    return err(Errors.contractInvalid('the tuning proposals file must be a JSON array', { file }));
  }
  return ok(json as TuningProposal[]);
}

async function writeProposals(projectRoot: string, proposals: ReadonlyArray<TuningProposal>, env: NodeJS.ProcessEnv): Promise<Result<void>> {
  const file = tuningProposalsPath(projectRoot, env);
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(proposals, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, file);
  } catch (cause) {
    return err(Errors.internal('cannot write the tuning proposals file', { file }, cause));
  }
  return ok(undefined);
}

/** Rules that already have an open (proposed/applied) proposal — propose skips them. */
function openRules(proposals: ReadonlyArray<TuningProposal>): Set<string> {
  return new Set(
    proposals
      .filter((p) => p.status === 'proposed' || p.status === 'applied')
      .map((p) => p.rule),
  );
}

export interface ProposeInput {
  readonly projectRoot: string;
  readonly analysis: TuningAnalysis;
  /** Cap on new proposals per cycle (cursor-kit: 3). */
  readonly maxNew?: number;
  readonly now?: Date;
  readonly env?: NodeJS.ProcessEnv;
}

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
    let n = existing.value.filter((p) => p.id.startsWith(`T-${day}`)).length + created.length + 1;
    let id = `T-${day}-${String(n).padStart(3, '0')}`;
    while (existing.value.some((p) => p.id === id) || created.some((p) => p.id === id)) {
      n += 1;
      id = `T-${day}-${String(n).padStart(3, '0')}`;
    }
    created.push({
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
    });
  }

  if (created.length > 0) {
    const written = await writeProposals(input.projectRoot, [...existing.value, ...created], env);
    if (!written.ok) return written;
  }
  return ok({ created, skipped: input.analysis.findings.length - created.length });
}

export interface DecisionInput {
  readonly projectRoot: string;
  readonly id: string;
  readonly to: 'applied' | 'rejected' | 'kept' | 'reverted';
  /** The DECLARED actor; anything but human is refused (ADR-0021). */
  readonly actor: { kind: 'human' } | { kind: 'agent'; host: string } | { kind: 'kit' };
  readonly by: string;
  /** apply: the PR/commit where the change landed. reject: why not. */
  readonly ref?: string;
  readonly reason?: string;
  /** keep: skip the usable-evaluation requirement. */
  readonly force?: boolean;
  readonly now?: Date;
  readonly env?: NodeJS.ProcessEnv;
}

const ALLOWED_FROM: Record<'applied' | 'rejected' | 'kept' | 'reverted', ReadonlyArray<TuningProposalStatus>> = {
  applied: ['proposed'],
  rejected: ['proposed'],
  kept: ['applied'],
  reverted: ['applied', 'kept'],
};

/**
 * The ONLY status change: human-only, journaled. Every decision is
 * appended to the kit chain AFTER the file write (the file is the
 * claim, the journal the audit); a journal failure reports
 * "not audited" without rolling back, exactly like graduation.
 */
export async function decideTuningProposal(
  input: DecisionInput,
): Promise<Result<TuningProposal>> {
  if (input.actor.kind !== 'human') {
    return err(
      Errors.contractInvalid('HUMAN_ONLY: tuning decisions are a human decision (ADR-0039); the invocation is declared as an agent', {
        id: input.id,
        to: input.to,
      }),
    );
  }
  const env = input.env ?? process.env;
  const existing = await readProposals(input.projectRoot, env);
  if (!existing.ok) return existing;
  const index = existing.value.findIndex((p) => p.id === input.id);
  if (index < 0) {
    return err(Errors.contractInvalid('no tuning proposal has that id', { id: input.id }));
  }
  const proposal = existing.value[index] as TuningProposal;
  const allowed = ALLOWED_FROM[input.to];
  if (!allowed.includes(proposal.status)) {
    return err(
      Errors.contractInvalid(
        `proposal is '${proposal.status}'; ${input.to} needs ${allowed.join(' or ')}`,
        { id: input.id },
      ),
    );
  }

  // One applied change at a time so effects stay attributable.
  if (input.to === 'applied') {
    const active = existing.value.filter((p) => p.status === 'applied' && p.id !== proposal.id);
    if (active.length > 0) {
      return err(
        Errors.contractInvalid(
          `${active.map((p) => p.id).join(', ')} is still applied and unevaluated; keep or revert it first so effects stay attributable`,
          { id: input.id, active: active.map((p) => p.id) },
        ),
      );
    }
    if ((input.ref ?? '').length === 0) {
      return err(
        Errors.contractInvalid('applying a proposal needs --ref <the PR or commit that made the change>', { id: input.id }),
      );
    }
  }
  if (input.to === 'rejected' && (input.reason ?? '').length === 0) {
    return err(Errors.contractInvalid('rejecting a proposal needs --reason <why not>', { id: input.id }));
  }
  if (input.to === 'kept') {
    const ev = proposal.evaluation;
    const usable = ev !== undefined && ev.verdict !== 'insufficient data';
    if (!usable && input.force !== true) {
      return err(
        Errors.contractInvalid(
          'no usable evaluation yet: run `kit tune evaluate ' + input.id + '` after enough completed runs (or --force)',
          { id: input.id },
        ),
      );
    }
  }
  if (input.to === 'reverted' && (input.ref ?? '').length === 0) {
    return err(
      Errors.contractInvalid('reverting a proposal needs --ref <the PR or commit that reverted the change>', { id: input.id }),
    );
  }

  const now = (input.now ?? new Date()).toISOString();
  let baseline: Record<string, number> | undefined = proposal.baseline;
  if (input.to === 'applied') {
    // Snapshot the current metrics as the evaluation baseline.
    const analysis = await analyzeTuning(input.projectRoot, { now: input.now ?? new Date() });
    if (!analysis.ok) {
      return err(Errors.internal('cannot snapshot the baseline: the analysis failed', { id: input.id }));
    }
    baseline = { ...analysis.value.metrics } as Record<string, number>;
  }

  const updated: TuningProposal = {
    ...proposal,
    status: input.to,
    ...(input.to === 'applied' ? { appliedAt: now, appliedBy: input.by, appliedRef: input.ref, baseline } : {}),
    ...(input.to === 'rejected' ? { rejectedBy: input.by, rejectReason: input.reason } : {}),
  };

  const next = [...existing.value];
  next[index] = updated;
  const written = await writeProposals(input.projectRoot, next, env);
  if (!written.ok) return written;

  const journaled = await appendJournalEvent(input.projectRoot, {
    featureId: TUNING_JOURNAL_CHAIN,
    kind: input.to === 'applied' ? 'tuning.applied' : input.to === 'rejected' ? 'tuning.rejected' : input.to === 'kept' ? 'tuning.kept' : 'tuning.reverted',
    actor: { kind: 'human' },
    payload: {
      proposalId: input.id,
      by: input.by,
      ...(input.ref !== undefined ? { ref: input.ref } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.to === 'applied' && baseline !== undefined ? { baseline } : {}),
    },
  });
  if (!journaled.ok) {
    return err(
      Errors.internal(
        `${input.id} moved to ${input.to} but the decision is not journaled: ${journaled.error.message}`,
        { id: input.id },
      ),
    );
  }
  return ok(updated);
}

/**
 * Evaluate every applied (or one) proposal against runs completed
 * after its apply: improved/neutral/worse on the proposal's metric,
 * with the quality guardrails able to veto as 'regressed quality'.
 * Agent-callable: it only computes and stores the verdict; a human
 * still keeps or reverts.
 */
export async function evaluateTuning(
  projectRoot: string,
  opts: { id?: string; thresholds?: { improve_threshold: number; min_runs_for_evaluation: number }; guardrails?: { max_first_pass_drop_pts: number; max_review_loops_increase_pct: number }; now?: Date; env?: NodeJS.ProcessEnv } = {},
): Promise<Result<Array<{ proposal: TuningProposal; evaluation: NonNullable<TuningProposal['evaluation']> }>>> {
  const env = opts.env ?? process.env;
  const existing = await readProposals(projectRoot, env);
  if (!existing.ok) return existing;
  const improveThreshold = opts.thresholds?.improve_threshold ?? 0.1;
  const needed = opts.thresholds?.min_runs_for_evaluation ?? 3;
  const gr = opts.guardrails ?? DEFAULT_TUNING_GUARDRAILS;

  const targets = existing.value.filter(
    (p) => p.status === 'applied' && (opts.id === undefined || p.id === opts.id),
  );
  const out: Array<{ proposal: TuningProposal; evaluation: NonNullable<TuningProposal['evaluation']> }> = [];

  for (const proposal of targets) {
    const analysis = await analyzeTuning(projectRoot, { now: opts.now ?? new Date() });
    if (!analysis.ok) return analysis;
    const after = analysis.value.metrics as Record<string, number>;
    const before = proposal.baseline ?? {};
    const runsAfter = analysis.value.completedRuns;
    const at = (opts.now ?? new Date()).toISOString();

    let evaluation: NonNullable<TuningProposal['evaluation']>;
    if (runsAfter < needed) {
      evaluation = {
        at,
        runsAfter,
        needed,
        verdict: 'insufficient data',
        recommendation: 'wait for more runs',
        guardrailBreaches: [],
      };
    } else {
      const b = before[proposal.metric];
      const v = after[proposal.metric];
      let verdict: NonNullable<TuningProposal['evaluation']>['verdict'] = 'no baseline';
      let changePct: number | undefined;
      if (b === undefined || v === undefined) {
        verdict = 'no baseline';
      } else if (b !== 0) {
        const change = (v - b) / Math.abs(b);
        changePct = Math.round(change * 1000) / 10;
        const good = METRIC_DIRECTION[proposal.metric] === 'higher' ? change : -change;
        verdict = good >= improveThreshold ? 'improved' : good <= -improveThreshold ? 'worse' : 'neutral';
      }
      // Quality guardrails veto: quality is not a trade.
      const fb = before['first_pass_rate'];
      const fa = after['first_pass_rate'];
      const lb = before['review_loops_per_run'];
      const la = after['review_loops_per_run'];
      const breaches: string[] = [];
      if (fb !== undefined && fa !== undefined && (fb - fa) * 100 > gr.max_first_pass_drop_pts) {
        breaches.push(`first-pass rate fell ${Math.round((fb - fa) * 100)} points`);
      }
      if (lb !== undefined && la !== undefined && lb > 0 && ((la - lb) / lb) * 100 > gr.max_review_loops_increase_pct) {
        breaches.push(`review loops per run rose ${Math.round(((la - lb) / lb) * 100)}%`);
      }
      if (breaches.length > 0 && verdict !== 'worse') {
        verdict = 'regressed quality';
      }
      const recommendation =
        verdict === 'improved' ? 'keep' : verdict === 'neutral' ? 'judge manually' : 'revert';
      evaluation = { at, runsAfter, needed, verdict, recommendation, ...(changePct !== undefined ? { changePct } : {}), guardrailBreaches: breaches };
    }

    const index = existing.value.findIndex((p) => p.id === proposal.id);
    const updated: TuningProposal = { ...proposal, evaluation };
    const next = [...existing.value];
    next[index] = updated;
    const written = await writeProposals(projectRoot, next, env);
    if (!written.ok) return written;
    out.push({ proposal: updated, evaluation });
  }

  return ok(out);
}
