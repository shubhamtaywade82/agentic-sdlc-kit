// packages/core/src/learning/tuning-store/decide.ts
// The decision transitions: apply and keep are human-only, reject and revert only take a change away, so an
// agent may make them (ADR-0060 Amendment 4). The checks run in a fixed order
// before anything is written. The file is written first, then the decision is journaled, so a
// journal failure reports "not audited" without rolling the file back, as graduation does.

import {
  Errors,
  err,
  ok,
  type Result,
  type TuningProposal,
  type TuningProposalStatus,
} from '@agentic-sdlc-kit/contracts';
import { automaticRefusal, decidesItself } from '../../approval/automatic.js';
import { appendJournalEvent } from '../../workflows/journal.js';
import { analyzeTuning } from '../tuning-analyzer.js';
import { TUNING_JOURNAL_CHAIN, readProposals, writeProposals } from './io.js';

export interface DecisionInput {
  readonly projectRoot: string;
  readonly id: string;
  readonly to: 'applied' | 'rejected' | 'kept' | 'reverted';
  /** The DECLARED actor (ADR-0021). */
  readonly actor: { kind: 'human' } | { kind: 'agent'; host: string } | { kind: 'kit' };
  readonly by: string;
  /** apply: the PR/commit where the change landed. reject: why not. */
  readonly ref?: string;
  readonly reason?: string;
  /** Recorded in the journal. Required, and checked again, when the actor is the kit. */
  readonly authorization?: object;
  /** keep: skip the usable-evaluation requirement. */
  readonly force?: boolean;
  readonly now?: Date;
  readonly env?: NodeJS.ProcessEnv;
}

type Decision = DecisionInput['to'];

const ALLOWED_FROM: Record<Decision, ReadonlyArray<TuningProposalStatus>> = {
  applied: ['proposed'],
  rejected: ['proposed'],
  kept: ['applied'],
  reverted: ['applied', 'kept'],
};

const AGENT_DECISIONS: ReadonlyArray<Decision> = ['rejected', 'reverted'];

/** What the kit may decide itself on cited evidence (ADR-0062), and under which operation name. */
const KIT_DECISIONS: ReadonlyMap<Decision, string> = new Map([
  ['applied', 'tune:apply'],
  ['kept', 'tune:keep'],
]);

/** A keep the kit may make needs an evaluation that ran and shows the change holding up. */
export async function keepBlockers(projectRoot: string, id: string, env: NodeJS.ProcessEnv = process.env): Promise<string[]> {
  const existing = await readProposals(projectRoot, env);
  const evaluation = existing.ok ? existing.value.find((p) => p.id === id)?.evaluation : undefined;
  const held = evaluation?.verdict === 'improved' || evaluation?.verdict === 'neutral';
  if (held && evaluation.guardrailBreaches.length === 0) return [];
  return ['the tuning evaluation does not show the change holding up'];
}

/** The kit never forces a keep past a missing evaluation: a missing check is not evidence. */
async function unsupportedKitDecision(input: DecisionInput): Promise<Result<never> | undefined> {
  const operation = KIT_DECISIONS.get(input.to);
  if (input.actor.kind !== 'kit' || operation === undefined) return undefined;
  const blockers = input.force ? ['a forced keep skips its evaluation'] : [];
  if (input.to === 'kept') blockers.push(...(await keepBlockers(input.projectRoot, input.id, input.env)));
  const refusal = await automaticRefusal(input.projectRoot, operation, input.authorization, blockers);
  return refusal ?? undefined;
}

const JOURNAL_KIND: Record<Decision, 'tuning.applied' | 'tuning.rejected' | 'tuning.kept' | 'tuning.reverted'> = {
  applied: 'tuning.applied',
  rejected: 'tuning.rejected',
  kept: 'tuning.kept',
  reverted: 'tuning.reverted',
};

/**
 * The ONLY status change, journaled under the actor who made it. Every decision is
 * appended to the kit chain AFTER the file write (the file is the
 * claim, the journal the audit); a journal failure reports
 * "not audited" without rolling back, exactly like graduation.
 */
export async function decideTuningProposal(input: DecisionInput): Promise<Result<TuningProposal>> {
  const actorRefusal = humanOnlyRefusal(input) ?? (await unsupportedKitDecision(input));
  if (actorRefusal !== undefined) return actorRefusal;
  const env = input.env ?? process.env;
  const existing = await readProposals(input.projectRoot, env);
  if (!existing.ok) return existing;
  const index = existing.value.findIndex((p) => p.id === input.id);
  if (index < 0) {
    return err(Errors.contractInvalid('no tuning proposal has that id', { id: input.id }));
  }
  const proposal = existing.value[index] as TuningProposal;
  const refusal = refusalFor(input, existing.value, proposal);
  if (refusal !== undefined) return refusal;

  const now = (input.now ?? new Date()).toISOString();
  const baseline = await baselineFor(input, proposal);
  if (!baseline.ok) return baseline;
  const updated = decidedProposal(input, proposal, now, baseline.value);
  const next = [...existing.value];
  next[index] = updated;
  const written = await writeProposals(input.projectRoot, next, env);
  if (!written.ok) return written;
  return journalDecision(input, updated, baseline.value);
}

function humanOnlyRefusal(input: DecisionInput): Result<TuningProposal> | undefined {
  if (input.actor.kind === 'human') return undefined;
  const operation = KIT_DECISIONS.get(input.to);
  if (input.actor.kind === 'kit' && operation !== undefined && decidesItself(input.projectRoot, operation)) return undefined;
  if (input.actor.kind === 'agent' && AGENT_DECISIONS.includes(input.to)) return undefined;
  return err(
    Errors.contractInvalid(
      `HUMAN_ONLY: moving a tuning proposal to '${input.to}' is a human decision (ADR-0039); the invocation is not declared as a human`,
      { id: input.id, to: input.to },
    ),
  );
}

/** The first failing precondition for the requested transition, or undefined when it may proceed. */
function refusalFor(
  input: DecisionInput,
  proposals: ReadonlyArray<TuningProposal>,
  proposal: TuningProposal,
): Result<TuningProposal> | undefined {
  if (!ALLOWED_FROM[input.to].includes(proposal.status)) {
    return err(
      Errors.contractInvalid(
        `proposal is '${proposal.status}'; ${input.to} needs ${ALLOWED_FROM[input.to].join(' or ')}`,
        { id: input.id },
      ),
    );
  }
  return (
    applyRefusal(input, proposals, proposal) ??
    rejectRefusal(input) ??
    keepRefusal(input, proposal) ??
    revertRefusal(input)
  );
}

/** Apply needs no other applied change in flight (so effects stay attributable) and a ref. */
function applyRefusal(
  input: DecisionInput,
  proposals: ReadonlyArray<TuningProposal>,
  proposal: TuningProposal,
): Result<TuningProposal> | undefined {
  if (input.to !== 'applied') return undefined;
  const active = proposals.filter((p) => p.status === 'applied' && p.id !== proposal.id);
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
  return undefined;
}

function rejectRefusal(input: DecisionInput): Result<TuningProposal> | undefined {
  if (input.to === 'rejected' && (input.reason ?? '').length === 0) {
    return err(Errors.contractInvalid('rejecting a proposal needs --reason <why not>', { id: input.id }));
  }
  return undefined;
}

/** Keep needs a usable evaluation unless forced. */
function keepRefusal(input: DecisionInput, proposal: TuningProposal): Result<TuningProposal> | undefined {
  if (input.to !== 'kept') return undefined;
  const ev = proposal.evaluation;
  const usable = ev !== undefined && ev.verdict !== 'insufficient data';
  if (usable || input.force === true) return undefined;
  return err(
    Errors.contractInvalid(
      'no usable evaluation yet: run `kit tune evaluate ' + input.id + '` after enough completed runs (or --force)',
      { id: input.id },
    ),
  );
}

function revertRefusal(input: DecisionInput): Result<TuningProposal> | undefined {
  if (input.to === 'reverted' && (input.ref ?? '').length === 0) {
    return err(
      Errors.contractInvalid('reverting a proposal needs --ref <the PR or commit that reverted the change>', { id: input.id }),
    );
  }
  return undefined;
}

/** Apply snapshots the current metrics as the evaluation baseline; every other transition keeps it. */
async function baselineFor(
  input: DecisionInput,
  proposal: TuningProposal,
): Promise<Result<Record<string, number> | undefined>> {
  if (input.to !== 'applied') return ok(proposal.baseline);
  const analysis = await analyzeTuning(input.projectRoot, { now: input.now ?? new Date() });
  if (!analysis.ok) {
    return err(Errors.internal('cannot snapshot the baseline: the analysis failed', { id: input.id }));
  }
  return ok({ ...analysis.value.metrics } as Record<string, number>);
}

function decidedProposal(
  input: DecisionInput,
  proposal: TuningProposal,
  now: string,
  baseline: Record<string, number> | undefined,
): TuningProposal {
  return {
    ...proposal,
    status: input.to,
    ...(input.to === 'applied'
      ? { appliedAt: now, appliedBy: input.by, appliedRef: input.ref, baseline }
      : {}),
    ...(input.to === 'rejected' ? { rejectedBy: input.by, rejectReason: input.reason } : {}),
  };
}

async function journalDecision(
  input: DecisionInput,
  updated: TuningProposal,
  baseline: Record<string, number> | undefined,
): Promise<Result<TuningProposal>> {
  const journaled = await appendJournalEvent(input.projectRoot, {
    featureId: TUNING_JOURNAL_CHAIN,
    kind: JOURNAL_KIND[input.to],
    actor: input.actor,
    payload: {
      proposalId: input.id,
      by: input.by,
      ...(input.ref !== undefined ? { ref: input.ref } : {}),
      ...(input.reason !== undefined ? { reason: input.reason } : {}),
      ...(input.to === 'applied' && baseline !== undefined ? { baseline } : {}),
      ...(input.authorization !== undefined ? { authorization: input.authorization } : {}),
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
