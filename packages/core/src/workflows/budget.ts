// packages/core/src/workflows/budget.ts
//
// PORT-4 (from the cursor-kit synthesis, ADR-0036): budget ceilings
// surfaced with every `kit next` protocol answer. loopctl.py printed
// turn/minute ceilings with every instruction and switched to economy
// text at 70% ("ECONOMY MODE") and 90% ("one smallest change or stop");
// this module is the kit's equivalent, derived ONLY from state the kit
// already persists:
//
//   wall-clock  -> the journal's `workflow.started` timestamp to now,
//                  against the profile's `budgets.runMinutes` ceiling
//                  (default 120). No wall-clock without a journal: the
//                  elapsed time of an unjournaled run is unknowable, and
//                  the budget is absent rather than guessed.
//   attempts    -> the current task+phase's recorded attempts (the
//                  recovery policy already caps feedback at 3; the
//                  budget surfaces the same fact the agent will hit).
//
// The 70%/90% economy thresholds are FIXED POLICY, not profile knobs —
// a budget the agent can negotiate upward is not a ceiling. There is
// deliberately NO token proxy: the kit measures process output and
// wall-clock, neither of which is a token count, and a fabricated
// proxy would be a number that looks like evidence but is not.

import type { NextActionBudget, ProjectProfile } from '@agentic-sdlc-kit/contracts';
import { readJournal } from './journal.js';
import { type TddPhase, type TddStepRecord } from '../tdd/cycle.js';
import { MAX_RECOVERY_ATTEMPTS } from '../recovery/policy.js';

/** Default run wall-clock budget when the profile has no `budgets.runMinutes`. */
export const DEFAULT_RUN_MINUTES = 120;

/** Economy thresholds (PORT-4). Fixed policy; not configurable. */
export const ECONOMY_THRESHOLD = 0.7;
export const FINAL_THRESHOLD = 0.9;

/** The profile's run-budget ceiling, default 120 minutes. */
export function runBudgetMinutes(profile: ProjectProfile | null): number {
  return profile?.budgets?.runMinutes ?? DEFAULT_RUN_MINUTES;
}

/**
 * Derive the economy verdict from the used ratio. At exactly 70% the
 * run is in economy mode; at exactly 90%, final. Rounding is the
 * caller's: `usedRatio` is computed floor-style so the verdict can
 * never fire early.
 */
export function economyFor(usedRatio: number): NextActionBudget['economy'] {
  if (usedRatio >= FINAL_THRESHOLD) return 'final';
  if (usedRatio >= ECONOMY_THRESHOLD) return 'economy';
  return 'normal';
}

/**
 * Whole elapsed minutes since `workflow.started`, derived from the
 * journal. A journal without the event (pre-journaling run states) has
 * no honest elapsed time: null, and the caller omits the budget.
 * A journal that fails to load is null for the same reason — the
 * protocol answer must not fail over an observability problem, it
 * just carries no budget.
 */
export async function elapsedMinutesSinceStart(
  projectRoot: string,
  featureId: string,
): Promise<number | null> {
  const res = await readJournal(projectRoot, featureId);
  if (!res.ok) return null;
  let startedAt: number | null = null;
  for (const event of res.value) {
    if (event.kind === 'workflow.started') {
      // The LAST start wins: a re-started run's clock begins anew.
      const ts = Date.parse(event.ts);
      if (!Number.isNaN(ts)) startedAt = ts;
    }
  }
  if (startedAt === null) return null;
  const elapsedMs = Date.now() - startedAt;
  if (elapsedMs < 0) return 0;
  return Math.floor(elapsedMs / 60_000);
}

/** Attempts recorded for the current task+phase — every attempt ran a command. */
export function phaseAttemptCount(
  records: readonly TddStepRecord[],
  phase: TddPhase,
): number {
  return records.filter((r) => r.phase === phase).length;
}

/**
 * Compose the budget for a run's next action. Null when the journal
 * cannot establish a start time: the caller omits `budget` entirely
 * (absent is honest; a zero-derived budget would be a guess).
 */
export async function computeBudget(
  projectRoot: string,
  featureId: string,
  profile: ProjectProfile | null,
  records: readonly TddStepRecord[] | null,
  phase: TddPhase | null,
): Promise<NextActionBudget | null> {
  const elapsed = await elapsedMinutesSinceStart(projectRoot, featureId);
  if (elapsed === null) return null;
  const ceiling = runBudgetMinutes(profile);
  // Floor the ratio: a budget report that fires the economy verdict a
  // minute early is a lie; a minute late is conservative.
  const usedRatio = Math.min(1, elapsed / ceiling);
  return {
    elapsedMinutes: elapsed,
    runMinutes: ceiling,
    usedRatio,
    economy: economyFor(usedRatio),
    phaseAttempts: records && phase ? phaseAttemptCount(records, phase) : 0,
    phaseMaxAttempts: MAX_RECOVERY_ATTEMPTS,
  };
}
