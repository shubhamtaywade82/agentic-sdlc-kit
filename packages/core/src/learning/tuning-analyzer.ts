// packages/core/src/learning/tuning-analyzer.ts
//
// PORT-7 (ADR-0039): the journal-derived scorecard. The analyzer reads
// the COMPLETED feature runs' journals and derives the tuning metrics
// — deterministic arithmetic over recorded events, never a model
// opinion, never a wall-clock the kit did not record itself.
//
// What the journal gives us (all hash-chained, all redacted):
//   phase.recorded / phase.failed   -> one attempt at a phase
//   (payload.phase, payload.status, payload.classification)
//   phase.rejected                  -> a rejected Red attempt (env,
//                                      compile, discovery…)
//   strength.recorded               -> a mutation-strength outcome
//   review.*                        -> the review lifecycle
//   workflow.finalized              -> the run completed
//
// The rules are a fixed table (findFindings), the thresholds are
// starting guesses (TuningThresholds), and a finding is only produced
// when completedRuns >= minRunsForFindings — a small sample is noisy,
// and the kit says so instead of guessing.

import {
  ok,
  type Result,
  type TuningAnalysis,
  type TuningFinding,
  type TuningGuardrails,
  type TuningMetric,
  type TuningThresholds,
} from '@agentic-sdlc-kit/contracts';
import { DEFAULT_TUNING_THRESHOLDS, DEFAULT_TUNING_GUARDRAILS, METRIC_DIRECTION } from '@agentic-sdlc-kit/contracts';
import { listFeatureRunStates } from '../workflows/next-action.js';
import { readJournal } from '../workflows/journal.js';

/** Metric aggregates over one run's journal. */
export interface RunMetrics {
  readonly tasks: number;
  readonly attempts: number;
  /** Phases whose first attempt in their task passed. */
  readonly firstPasses: number;
  /** Total phase slots measured for first_pass_rate (one per task+phase reached). */
  readonly phaseSlots: number;
  readonly greenFailures: number;
  readonly redRejections: number;
  readonly reviewLoops: number;
  /** Tasks that hit the recovery attempt ceiling (blocked). */
  readonly blockedTasks: number;
  readonly strengthFailures: number;
}

const EMPTY: RunMetrics = {
  tasks: 0,
  attempts: 0,
  firstPasses: 0,
  phaseSlots: 0,
  greenFailures: 0,
  redRejections: 0,
  reviewLoops: 0,
  blockedTasks: 0,
  strengthFailures: 0,
};

function combine(all: ReadonlyArray<RunMetrics>): RunMetrics {
  const out = { ...EMPTY };
  for (const m of all) {
    out.tasks += m.tasks;
    out.attempts += m.attempts;
    out.firstPasses += m.firstPasses;
    out.phaseSlots += m.phaseSlots;
    out.greenFailures += m.greenFailures;
    out.redRejections += m.redRejections;
    out.reviewLoops += m.reviewLoops;
    out.blockedTasks += m.blockedTasks;
    out.strengthFailures += m.strengthFailures;
  }
  return out;
}

const ratio = (a: number, b: number): number => (b === 0 ? 0 : a / b);

/** Aggregate the metric table the thresholds and proposals speak in. */
export function metricsTable(m: RunMetrics): Record<TuningMetric, number> {
  return {
    attempts_per_task: ratio(m.attempts, m.tasks),
    first_pass_rate: ratio(m.firstPasses, m.phaseSlots),
    green_failures_per_task: ratio(m.greenFailures, m.tasks),
    red_rejections_per_task: ratio(m.redRejections, m.tasks),
    review_loops_per_run: m.reviewLoops,
    blocked_rate: ratio(m.blockedTasks, m.tasks),
    strength_failures_per_task: ratio(m.strengthFailures, m.tasks),
  };
}

// ---------------------------------------------------------------------------
// One run's metrics from its journal
// ---------------------------------------------------------------------------

interface TaskPhaseSlot {
  attempts: number;
  /** True when the slot's FIRST attempt recorded a pass. */
  firstPassed: boolean;
  /** True when the slot EVER passed (a slot that advanced is not blocked). */
  everPassed: boolean;
}

function runMetricsFromEvents(events: ReadonlyArray<{ kind: string; taskId?: string; payload: Record<string, unknown> }>): RunMetrics {
  // Per task+phase: attempt count and whether the FIRST attempt passed.
  const slots = new Map<string, TaskPhaseSlot>();
  let greenFailures = 0;
  let redRejections = 0;
  let reviewLoops = 0;
  let strengthFailures = 0;
  const blockedTasks = new Set<string>();
  const tasks = new Set<string>();

  for (const e of events) {
    const taskId = e.taskId ?? '_';
    const phase = typeof e.payload['phase'] === 'string' ? e.payload['phase'] : '';
    switch (e.kind) {
      case 'phase.recorded':
      case 'phase.failed':
      case 'phase.rejected': {
        if (phase === '') continue;
        const key = `${taskId}:${phase}`;
        tasks.add(taskId);
        const slot = slots.get(key) ?? { attempts: 0, firstPassed: false, everPassed: false };
        slot.attempts += 1;
        slots.set(key, slot);
        if (e.kind === 'phase.recorded') {
          slot.everPassed = true;
          if (slot.attempts === 1) slot.firstPassed = true;
        } else if (e.kind === 'phase.failed' && phase === 'green') {
          greenFailures += 1;
        } else if (e.kind === 'phase.rejected') {
          redRejections += 1;
        }
        break;
      }
      case 'review.collected': {
        reviewLoops += 1;
        break;
      }
      case 'strength.recorded': {
        if (e.payload['status'] === 'failed') strengthFailures += 1;
        break;
      }
      default:
        break;
    }
  }

  // A task is blocked when a phase slot hit the recovery ceiling (3
  // attempts) and NEVER passed: a slot that eventually advanced is slow,
  // not blocked. firstPassed measures first-attempt quality; everPassed
  // separates "slow" from "stuck".
  for (const [key, slot] of slots) {
    if (slot.attempts >= 3 && !slot.everPassed) {
      blockedTasks.add(key.split(':')[0] ?? '_');
    }
  }

  let firstPasses = 0;
  for (const slot of slots.values()) {
    if (slot.firstPassed) firstPasses += 1;
  }

  return {
    tasks: tasks.size,
    attempts: [...slots.values()].reduce((n, s) => n + s.attempts, 0),
    firstPasses,
    phaseSlots: slots.size,
    greenFailures,
    redRejections,
    reviewLoops,
    blockedTasks: blockedTasks.size,
    strengthFailures,
  };
}

// ---------------------------------------------------------------------------
// Findings: a fixed rule table
// ---------------------------------------------------------------------------

type Thresholds = TuningThresholds;
type Guardrails = TuningGuardrails;

function excess(metric: TuningMetric, value: number, threshold: number): number {
  if (threshold <= 0) return 1;
  return METRIC_DIRECTION[metric] === 'higher' ? threshold / Math.max(value, 1e-9) : value / threshold;
}

function mk(
  rule: string,
  severity: 'high' | 'medium' | 'low',
  title: string,
  metric: TuningMetric,
  value: number,
  threshold: number,
  evidence: ReadonlyArray<string>,
  target: string,
  action: string,
): TuningFinding {
  return {
    rule,
    severity,
    title,
    metric,
    value,
    threshold,
    excess: excess(metric, value, threshold),
    evidence: [...evidence],
    target,
    action,
  };
}

/** Deterministic rules: every threshold comparison and fix is fixed text. */
function findFindings(
  table: Record<TuningMetric, number>,
  completedRuns: number,
  tasks: number,
  th: Thresholds,
): TuningFinding[] {
  const out: TuningFinding[] = [];
  const evidence = (lines: string[]) => [`${completedRuns} completed runs, ${tasks} tasks`, ...lines];

  if (table.attempts_per_task > th.attempts_per_task) {
    out.push(
      mk('R-ATTEMPTS', 'medium', 'Phase attempts per task are high', 'attempts_per_task', table.attempts_per_task, th.attempts_per_task,
        evidence([`attempts_per_task ${table.attempts_per_task.toFixed(2)} over ${th.attempts_per_task}`]),
        'task slicing (plan), the recovery hints (ADR-0037)',
        'Slice tasks smaller and sharpen the recovery hints so failed attempts teach the next one; a task that needs more than ~2 phase attempts is usually carrying two problems.'),
    );
  }
  if (table.first_pass_rate < th.first_pass_rate) {
    out.push(
      mk('R-FIRST-PASS', 'high', 'First-attempt success is low', 'first_pass_rate', table.first_pass_rate, th.first_pass_rate,
        evidence([`first_pass_rate ${(table.first_pass_rate * 100).toFixed(0)}% under the ${th.first_pass_rate * 100}% minimum`]),
        'the red/green discipline (AGENTS guidance, host skill text)',
        'Raise red quality: the failing test must target one behavior and fail for the asserted reason; require the exact verification command in the red evidence.'),
    );
  }
  if (table.green_failures_per_task > th.green_failures_per_task) {
    out.push(
      mk('R-GREEN', 'medium', 'Green attempts fail repeatedly', 'green_failures_per_task', table.green_failures_per_task, th.green_failures_per_task,
        evidence([`green_failures_per_task ${table.green_failures_per_task.toFixed(2)} over ${th.green_failures_per_task}`]),
        'red quality (the failing test pinpoints the behavior)',
        'Make red tests precise — a green that needs several attempts means the red test under-specified the behavior or leaked setup assumptions.'),
    );
  }
  if (table.red_rejections_per_task > th.red_rejections_per_task) {
    out.push(
      mk('R-RED-REJECT', 'medium', 'Red evidence keeps being rejected', 'red_rejections_per_task', table.red_rejections_per_task, th.red_rejections_per_task,
        evidence([`red_rejections_per_task ${table.red_rejections_per_task.toFixed(2)} over ${th.red_rejections_per_task}`]),
        'the red classification gate (ADR-0018), environment setup',
        'Environment, compile and discovery failures are being spent as red attempts: check the test command and environment before the run, so red failures are real assertion failures.'),
    );
  }
  if (table.review_loops_per_run > th.review_loops_per_run) {
    out.push(
      mk('R-REVIEW', 'medium', 'Review loops per run are high', 'review_loops_per_run', table.review_loops_per_run, th.review_loops_per_run,
        evidence([`review_loops_per_run ${table.review_loops_per_run.toFixed(2)} over ${th.review_loops_per_run}`]),
        'review findings feeding back into design (ADR-0032)',
        'Feed the recurring review-finding categories into the design phase: findings that repeat are design-stage defects.'),
    );
  }
  if (table.blocked_rate > th.blocked_rate) {
    out.push(
      mk('R-BLOCKED', 'high', 'Tasks hit the attempt ceiling and block', 'blocked_rate', table.blocked_rate, th.blocked_rate,
        evidence([`blocked_rate ${(table.blocked_rate * 100).toFixed(0)}% over ${(th.blocked_rate * 100).toFixed(0)}%`]),
        'task slicing, verification environment',
        'Blocked tasks mean three same-gap failures: slice smaller, stabilize the environment, and stop spending attempts on the same gap (the stop-gate escalation exists for this).'),
    );
  }
  if (table.strength_failures_per_task > th.strength_failures_per_task) {
    out.push(
      mk('R-STRENGTH', 'low', 'Mutation strength fails often', 'strength_failures_per_task', table.strength_failures_per_task, th.strength_failures_per_task,
        evidence([`strength_failures_per_task ${table.strength_failures_per_task.toFixed(2)} over ${th.strength_failures_per_task}`]),
        'test-strength policy (ADR-0022)',
        'Surviving mutants are tests that do not pin behavior: add boundary and negative-path cases at red time, not after strength fails.'),
    );
  }

  const order: Record<'high' | 'medium' | 'low', number> = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => order[a.severity] - order[b.severity] || b.excess - a.excess);
  return out;
}

// ---------------------------------------------------------------------------
// The analysis
// ---------------------------------------------------------------------------

/**
 * Analyze the project's completed runs: derive the metric table from
 * their journals, then run the fixed rule table. NEVER fabricates: a
 * journal that cannot be read degrades that run out of the sample with
 * an honest count, and findings appear only past the noise floor.
 */
export async function analyzeTuning(
  projectRoot: string,
  opts: { thresholds?: Thresholds; guardrails?: Guardrails; now?: Date } = {},
): Promise<Result<TuningAnalysis>> {
  const th = opts.thresholds ?? DEFAULT_TUNING_THRESHOLDS;
  const _gr = opts.guardrails ?? DEFAULT_TUNING_GUARDRAILS; // guardrails gate evaluate, not findings
  void _gr;
  const now = (opts.now ?? new Date()).toISOString();

  const active = await listFeatureRunStates(projectRoot);
  const perRun: RunMetrics[] = [];
  let completed = 0;
  for (const entry of active) {
    // A completed run is one whose journal carries workflow.finalized.
    const journal = await readJournal(projectRoot, entry.featureId);
    if (!journal.ok) {
      // Unreadable journal: skip the run from the sample (never guess).
      continue;
    }
    const events = journal.value;
    const finalized = events.some((e) => e.kind === 'workflow.finalized');
    if (!finalized) continue;
    completed += 1;
    perRun.push(runMetricsFromEvents(events));
  }

  const agg = combine(perRun);
  const table = metricsTable(agg);
  const findings = completed >= th.min_runs_for_findings ? findFindings(table, completed, agg.tasks, th) : [];

  return ok({
    schemaVersion: 1 as const,
    generatedAt: now,
    completedRuns: completed,
    tasks: agg.tasks,
    findings,
    metrics: Object.fromEntries(Object.entries(table)) as Record<string, number>,
  });
}
