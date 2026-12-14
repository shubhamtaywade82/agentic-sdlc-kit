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

export type { RunMetrics } from './tuning-analyzer/metrics.js';
export { metricsTable } from './tuning-analyzer/metrics.js';
export { analyzeTuning } from './tuning-analyzer/analyze.js';
