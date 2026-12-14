// packages/core/src/learning/tuning-store/evaluate.ts
// Evaluation of applied proposals against the runs completed after their apply. Improved, neutral
// or worse on the proposal's metric, with the quality guardrails able to veto an improvement as
// 'regressed quality'. Agent-callable: it only computes and stores the verdict; a human still keeps
// or reverts.

import {
  DEFAULT_TUNING_GUARDRAILS,
  METRIC_DIRECTION,
  ok,
  type Result,
  type TuningAnalysis,
  type TuningProposal,
} from '@agentic-sdlc-kit/contracts';
import { analyzeTuning } from '../tuning-analyzer.js';
import { readProposals, writeProposals } from './io.js';

type Evaluation = NonNullable<TuningProposal['evaluation']>;
type Verdict = Evaluation['verdict'];
type Guardrails = NonNullable<EvaluateOptions['guardrails']>;

export interface EvaluatedProposal {
  proposal: TuningProposal;
  evaluation: Evaluation;
}

export interface EvaluateOptions {
  id?: string;
  thresholds?: { improve_threshold: number; min_runs_for_evaluation: number };
  guardrails?: { max_first_pass_drop_pts: number; max_review_loops_increase_pct: number };
  now?: Date;
  env?: NodeJS.ProcessEnv;
}

interface EvaluationSettings {
  readonly improveThreshold: number;
  readonly needed: number;
  readonly guardrails: Guardrails;
}

export async function evaluateTuning(
  projectRoot: string,
  opts: EvaluateOptions = {},
): Promise<Result<EvaluatedProposal[]>> {
  const env = opts.env ?? process.env;
  const existing = await readProposals(projectRoot, env);
  if (!existing.ok) return existing;
  const settings = settingsFrom(opts);
  const targets = existing.value.filter(
    (p) => p.status === 'applied' && (opts.id === undefined || p.id === opts.id),
  );
  const out: EvaluatedProposal[] = [];
  for (const proposal of targets) {
    const analysis = await analyzeTuning(projectRoot, { now: opts.now ?? new Date() });
    if (!analysis.ok) return analysis;
    const at = (opts.now ?? new Date()).toISOString();
    const evaluation = evaluateProposal(proposal, analysis.value, settings, at);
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

function settingsFrom(opts: EvaluateOptions): EvaluationSettings {
  return {
    improveThreshold: opts.thresholds?.improve_threshold ?? 0.1,
    needed: opts.thresholds?.min_runs_for_evaluation ?? 3,
    guardrails: opts.guardrails ?? DEFAULT_TUNING_GUARDRAILS,
  };
}

function evaluateProposal(
  proposal: TuningProposal,
  analysis: TuningAnalysis,
  settings: EvaluationSettings,
  at: string,
): Evaluation {
  const runsAfter = analysis.completedRuns;
  if (runsAfter < settings.needed) {
    return {
      at,
      runsAfter,
      needed: settings.needed,
      verdict: 'insufficient data',
      recommendation: 'wait for more runs',
      guardrailBreaches: [],
    };
  }
  const after = analysis.metrics as Record<string, number>;
  const before = proposal.baseline ?? {};
  const trend = metricTrend(proposal.metric, before, after, settings.improveThreshold);
  // Quality guardrails veto: quality is not a trade.
  const breaches = guardrailBreaches(before, after, settings.guardrails);
  const verdict: Verdict =
    breaches.length > 0 && trend.verdict !== 'worse' ? 'regressed quality' : trend.verdict;
  const recommendation =
    verdict === 'improved' ? 'keep' : verdict === 'neutral' ? 'judge manually' : 'revert';
  return {
    at,
    runsAfter,
    needed: settings.needed,
    verdict,
    recommendation,
    ...(trend.changePct !== undefined ? { changePct: trend.changePct } : {}),
    guardrailBreaches: breaches,
  };
}

/** The verdict on the proposal's own metric. No baseline, or a zero baseline, yields no verdict. */
function metricTrend(
  metric: TuningProposal['metric'],
  before: Record<string, number>,
  after: Record<string, number>,
  threshold: number,
): { verdict: Verdict; changePct?: number } {
  const b = before[metric];
  const v = after[metric];
  if (b === undefined || v === undefined || b === 0) return { verdict: 'no baseline' };
  const change = (v - b) / Math.abs(b);
  const changePct = Math.round(change * 1000) / 10;
  const good = METRIC_DIRECTION[metric] === 'higher' ? change : -change;
  const verdict: Verdict =
    good >= threshold ? 'improved' : good <= -threshold ? 'worse' : 'neutral';
  return { verdict, changePct };
}

/** Quality breaches, in fixed order: first-pass rate drop, then review-loop increase. */
function guardrailBreaches(
  before: Record<string, number>,
  after: Record<string, number>,
  gr: Guardrails,
): string[] {
  const breaches: string[] = [];
  const fb = before['first_pass_rate'];
  const fa = after['first_pass_rate'];
  if (fb !== undefined && fa !== undefined && (fb - fa) * 100 > gr.max_first_pass_drop_pts) {
    breaches.push(`first-pass rate fell ${Math.round((fb - fa) * 100)} points`);
  }
  const lb = before['review_loops_per_run'];
  const la = after['review_loops_per_run'];
  if (
    lb !== undefined &&
    la !== undefined &&
    lb > 0 &&
    ((la - lb) / lb) * 100 > gr.max_review_loops_increase_pct
  ) {
    breaches.push(`review loops per run rose ${Math.round(((la - lb) / lb) * 100)}%`);
  }
  return breaches;
}
