import type { TuningMetric } from '@agentic-sdlc-kit/contracts';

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

export function combine(all: ReadonlyArray<RunMetrics>): RunMetrics {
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
