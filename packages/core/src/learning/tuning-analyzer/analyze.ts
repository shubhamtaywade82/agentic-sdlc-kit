import {
  DEFAULT_TUNING_GUARDRAILS,
  DEFAULT_TUNING_THRESHOLDS,
  ok,
  type Result,
  type TuningAnalysis,
  type TuningGuardrails,
  type TuningThresholds,
} from '@agentic-sdlc-kit/contracts';
import { readJournal } from '../../workflows/journal.js';
import { listFeatureRunStates } from '../../workflows/next-action.js';
import { findFindings } from './findings.js';
import { combine, metricsTable, type RunMetrics } from './metrics.js';
import { runMetricsFromEvents } from './run-metrics.js';

/** Metrics for every completed run. A run is completed when its journal carries workflow.finalized. */
async function completedRunMetrics(projectRoot: string): Promise<RunMetrics[]> {
  const active = await listFeatureRunStates(projectRoot);
  const perRun: RunMetrics[] = [];
  for (const entry of active) {
    const journal = await readJournal(projectRoot, entry.featureId);
    // Unreadable journal: skip the run from the sample (never guess).
    if (!journal.ok) continue;
    const events = journal.value;
    if (!events.some((e) => e.kind === 'workflow.finalized')) continue;
    perRun.push(runMetricsFromEvents(events));
  }
  return perRun;
}

/**
 * Analyze the project's completed runs: derive the metric table from
 * their journals, then run the fixed rule table. NEVER fabricates: a
 * journal that cannot be read degrades that run out of the sample with
 * an honest count, and findings appear only past the noise floor.
 */
export async function analyzeTuning(
  projectRoot: string,
  opts: { thresholds?: TuningThresholds; guardrails?: TuningGuardrails; now?: Date } = {},
): Promise<Result<TuningAnalysis>> {
  const th = opts.thresholds ?? DEFAULT_TUNING_THRESHOLDS;
  const _gr = opts.guardrails ?? DEFAULT_TUNING_GUARDRAILS; // guardrails gate evaluate, not findings
  void _gr;
  const now = (opts.now ?? new Date()).toISOString();
  const perRun = await completedRunMetrics(projectRoot);
  const completed = perRun.length;
  const agg = combine(perRun);
  const table = metricsTable(agg);
  const findings =
    completed >= th.min_runs_for_findings ? findFindings(table, completed, agg.tasks, th) : [];
  return ok({
    schemaVersion: 1 as const,
    generatedAt: now,
    completedRuns: completed,
    tasks: agg.tasks,
    findings,
    metrics: Object.fromEntries(Object.entries(table)) as Record<string, number>,
  });
}
