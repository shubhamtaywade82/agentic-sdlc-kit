// packages/core/src/learning/graduation.ts
//
// The graduation gate (issue #47, ADR-0030). Pure transitions over a memory entry's lifecycle. The only
// route to `graduated` is a hold-out bench delta that clears the policy. A regression moves a rule to
// `suspect` and, after enough consecutive regressions, to `retired`. Nothing here writes: the caller
// persists the returned entry and journals the returned transition.

import {
  GraduationPolicySchema,
  type BenchDelta,
  type EngineeringMemoryEntry,
  type GraduationPolicy,
  type LearningLifecycle,
  type LifecycleState,
} from '@agentic-sdlc-kit/contracts';

/**
 * Defaults from issue #47. `minHoldoutRuns` is 100 per side (ADR-0030): at 10 runs a 20-point gain
 * never clears its 95% interval, so a smaller default would refuse real improvements as noise.
 */
export const DEFAULT_GRADUATION_POLICY: GraduationPolicy = GraduationPolicySchema.parse({
  minDelta: 0,
  maxCostDeltaPct: 10,
  retireAfterRegressions: 2,
  minHoldoutRuns: 100,
});

export interface Transition {
  readonly from: LifecycleState;
  readonly to: LifecycleState;
  readonly reason: string;
}

export type GateResult =
  | { readonly ok: true; readonly entry: EngineeringMemoryEntry; readonly transition: Transition }
  | { readonly ok: false; readonly refusal: 'retired_is_terminal' };

/** An entry written before the lifecycle existed is an unvalidated candidate. */
export function lifecycleOf(entry: EngineeringMemoryEntry): LearningLifecycle {
  return entry.lifecycle ?? { state: 'candidate', consecutiveRegressions: 0 };
}

function moveTo(
  entry: EngineeringMemoryEntry,
  next: LearningLifecycle,
  reason: string,
  lastValidatedAt?: string,
): GateResult {
  const from = lifecycleOf(entry).state;
  const updated: EngineeringMemoryEntry = { ...entry, lifecycle: next };
  if (lastValidatedAt !== undefined) updated.lastValidatedAt = lastValidatedAt;
  return { ok: true, entry: updated, transition: { from, to: next.state, reason } };
}

/** The candidate TTL stops applying once a rule is validated. */
function withoutCandidateExpiry(entry: EngineeringMemoryEntry): EngineeringMemoryEntry {
  const { expiresAt: _expiry, ...rest } = entry;
  void _expiry;
  return rest;
}

/** The first blocker to graduation, or undefined when the delta clears the policy. */
function graduationBlocker(delta: BenchDelta, policy: GraduationPolicy): string | undefined {
  if (delta.successDelta < policy.minDelta) return 'delta_below_minimum';
  // A point estimate above the bar is not enough: its interval must not reach below it (ADR-0030).
  if (delta.successDeltaLowerBound < policy.minDelta) return 'delta_not_significant';
  if (delta.costDeltaPct > policy.maxCostDeltaPct) return 'cost_over_budget';
  return undefined;
}

function considerCandidate(
  entry: EngineeringMemoryEntry,
  delta: BenchDelta,
  policy: GraduationPolicy,
): GateResult {
  const blocker = graduationBlocker(delta, policy);
  if (blocker !== undefined) {
    // The evaluation is recorded even when it does not graduate, so the rejection stays auditable.
    return moveTo(entry, { state: 'candidate', consecutiveRegressions: 0, delta }, blocker);
  }
  return moveTo(
    withoutCandidateExpiry(entry),
    { state: 'graduated', consecutiveRegressions: 0, delta },
    'graduated',
    delta.evaluatedAt,
  );
}

function reconsiderValidated(
  entry: EngineeringMemoryEntry,
  state: 'graduated' | 'suspect',
  delta: BenchDelta,
  policy: GraduationPolicy,
): GateResult {
  if (delta.successDelta >= 0) {
    if (state === 'suspect' && delta.successDeltaLowerBound < policy.minDelta) {
      // Recovery is graduation again, so it clears the same significance bar (ADR-0030).
      return moveTo(entry, { ...lifecycleOf(entry), delta }, 'recovery_not_significant');
    }
    const reason = state === 'suspect' ? 'recovered' : 'still_validated';
    return moveTo(
      entry,
      { state: 'graduated', consecutiveRegressions: 0, delta },
      reason,
      delta.evaluatedAt,
    );
  }
  const regressions = lifecycleOf(entry).consecutiveRegressions + 1;
  if (regressions >= policy.retireAfterRegressions) {
    return moveTo(
      entry,
      { state: 'retired', consecutiveRegressions: regressions, delta },
      'retired_after_regressions',
    );
  }
  const reason = state === 'suspect' ? 'regressed_again' : 'regressed';
  return moveTo(entry, { state: 'suspect', consecutiveRegressions: regressions, delta }, reason);
}

/**
 * Applies one hold-out bench delta to an entry. A candidate graduates only when the delta clears the
 * policy. A graduated or suspect rule is re-judged by the delta. A retired rule is terminal: it must
 * re-enter as a new candidate.
 */
export function applyBenchDelta(
  entry: EngineeringMemoryEntry,
  delta: BenchDelta,
  policy: GraduationPolicy,
): GateResult {
  const { state } = lifecycleOf(entry);
  if (state === 'retired') return { ok: false, refusal: 'retired_is_terminal' };
  if (state === 'candidate') return considerCandidate(entry, delta, policy);
  return reconsiderValidated(entry, state, delta, policy);
}

/**
 * Retires a never-evaluated candidate whose expiry has passed. A candidate that has a recorded delta is
 * left alone: it was measured, and only a later delta or a person may change it.
 */
export function expireUnevaluated(entry: EngineeringMemoryEntry, now: Date): GateResult {
  const lifecycle = lifecycleOf(entry);
  const from = lifecycle.state;
  const unevaluatedCandidate = from === 'candidate' && lifecycle.delta === undefined;
  if (!unevaluatedCandidate) {
    return { ok: true, entry, transition: { from, to: from, reason: 'not_expirable' } };
  }
  // An entry with no expiry, or with an unparseable one, is not expired: that is the safe reading.
  const expired = entry.expiresAt !== undefined && Date.parse(entry.expiresAt) <= now.getTime();
  if (!expired) {
    return { ok: true, entry, transition: { from, to: from, reason: 'not_yet_expired' } };
  }
  return moveTo(entry, { state: 'retired', consecutiveRegressions: 0 }, 'expired_unevaluated');
}
