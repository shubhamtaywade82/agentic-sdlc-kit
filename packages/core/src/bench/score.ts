// packages/core/src/bench/score.ts
//
// Scoring for the agent regression benchmark (roadmap Phase 5). Pure: classifies one run from
// deterministic facts and summarises a set of runs. Infrastructure errors never count as agent
// failures, and they never count toward the success rate.

import type { BenchOutcome, BenchRun, BenchSummary } from '@agentic-sdlc-kit/contracts';

export interface RunFacts {
  readonly runner: { spawnError: boolean; timedOut: boolean; exitCode: number | null };
  readonly acceptance: { spawnError: boolean; allPassed: boolean; failedCheck: string | null };
  readonly worktreeOk: boolean;
}

/** Classifies one run. Environment failures are infra_error; a run the agent finished is scored. */
export function classifyRun(facts: RunFacts): { outcome: BenchOutcome; reason: string } {
  if (!facts.worktreeOk) return { outcome: 'infra_error', reason: 'could not create the disposable worktree' };
  if (facts.runner.spawnError) return { outcome: 'infra_error', reason: 'the agent runner is not installed' };
  if (facts.runner.timedOut) return { outcome: 'agent_failed', reason: 'the agent exceeded its time budget' };
  if (facts.runner.exitCode !== 0) return { outcome: 'agent_failed', reason: `the agent exited ${facts.runner.exitCode}` };
  if (facts.acceptance.spawnError) return { outcome: 'infra_error', reason: 'an acceptance tool is not installed' };
  if (!facts.acceptance.allPassed) {
    return { outcome: 'agent_failed', reason: `acceptance failed at ${facts.acceptance.failedCheck ?? 'a check'}` };
  }
  return { outcome: 'success', reason: 'every acceptance check passed' };
}

/** Wilson score interval, 95%. Honest about small samples: it is wide when n is small. */
export function wilson95(successes: number, n: number): { low: number; high: number } | null {
  if (n === 0) return null;
  const z = 1.959963984540054;
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2 : sorted[mid] ?? null;
}

export function summarise(runs: readonly BenchRun[]): BenchSummary {
  const successes = runs.filter((r) => r.outcome === 'success').length;
  const agentFailures = runs.filter((r) => r.outcome === 'agent_failed').length;
  const infraErrors = runs.filter((r) => r.outcome === 'infra_error').length;
  const scored = successes + agentFailures;
  return {
    runs: runs.length,
    successes,
    agentFailures,
    infraErrors,
    successRate: scored === 0 ? null : successes / scored,
    interval95: wilson95(successes, scored),
    medianDurationMs: median(runs.filter((r) => r.outcome !== 'infra_error').map((r) => r.durationMs)),
  };
}

export function renderMarkdown(report: { suite: { name: string; version: string }; generatedAt: string; runs: readonly BenchRun[]; tune: BenchSummary; holdout: BenchSummary }): string {
  const pct = (v: number | null): string => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);
  const block = (label: string, s: BenchSummary): string[] => [
    `### ${label}`,
    '',
    `- runs: ${s.runs} (success ${s.successes}, agent failed ${s.agentFailures}, infrastructure errors ${s.infraErrors})`,
    `- success rate: ${pct(s.successRate)}${s.interval95 ? ` (95% interval ${pct(s.interval95.low)} to ${pct(s.interval95.high)})` : ''}`,
    `- median duration: ${s.medianDurationMs === null ? 'n/a' : `${Math.round(s.medianDurationMs)} ms`}`,
    '',
  ];
  const rows = report.runs.map((r) => `| ${r.task} | ${r.split} | ${r.outcome} | ${r.durationMs} | ${r.reason} |`);
  return [
    `# Benchmark: ${report.suite.name} ${report.suite.version}`,
    '',
    `Generated ${report.generatedAt}. Infrastructure errors are reported apart from agent failures and are excluded from the success rate. A success rate on a small sample is uncertain; read the interval.`,
    '',
    ...block('Tune split', report.tune),
    ...block('Hold-out split (never used for tuning)', report.holdout),
    '| task | split | outcome | ms | reason |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}
