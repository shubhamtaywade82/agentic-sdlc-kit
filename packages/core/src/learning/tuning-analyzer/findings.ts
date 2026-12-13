import {
  METRIC_DIRECTION,
  type TuningFinding,
  type TuningMetric,
  type TuningThresholds,
} from '@agentic-sdlc-kit/contracts';

// ---------------------------------------------------------------------------
// Findings: a fixed rule table
// ---------------------------------------------------------------------------

function excess(metric: TuningMetric, value: number, threshold: number): number {
  if (threshold <= 0) return 1;
  return METRIC_DIRECTION[metric] === 'higher' ? threshold / Math.max(value, 1e-9) : value / threshold;
}

interface FindingSpec {
  readonly rule: string;
  readonly severity: 'high' | 'medium' | 'low';
  readonly title: string;
  readonly metric: TuningMetric;
  readonly value: number;
  readonly threshold: number;
  readonly evidence: ReadonlyArray<string>;
  readonly target: string;
  readonly action: string;
}

/** Field order is the order the finding serializes in, so it is fixed here. */
function finding(spec: FindingSpec): TuningFinding {
  return {
    rule: spec.rule,
    severity: spec.severity,
    title: spec.title,
    metric: spec.metric,
    value: spec.value,
    threshold: spec.threshold,
    excess: excess(spec.metric, spec.value, spec.threshold),
    evidence: [...spec.evidence],
    target: spec.target,
    action: spec.action,
  };
}

/** Everything a rule reads: the metric table, the thresholds, and the sample it came from. */
interface RuleInput {
  readonly table: Record<TuningMetric, number>;
  readonly th: TuningThresholds;
  readonly completedRuns: number;
  readonly tasks: number;
}

function summary(input: RuleInput, lines: string[]): string[] {
  return [`${input.completedRuns} completed runs, ${input.tasks} tasks`, ...lines];
}

type Rule = (input: RuleInput) => TuningFinding | undefined;

const ruleAttempts: Rule = (input) => {
  const { table, th } = input;
  if (table.attempts_per_task > th.attempts_per_task) {
    return finding({
      rule: 'R-ATTEMPTS',
      severity: 'medium',
      title: 'Phase attempts per task are high',
      metric: 'attempts_per_task',
      value: table.attempts_per_task,
      threshold: th.attempts_per_task,
      evidence: summary(input, [
        `attempts_per_task ${table.attempts_per_task.toFixed(2)} over ${th.attempts_per_task}`,
      ]),
      target: 'task slicing (plan), the recovery hints (ADR-0037)',
      action:
        'Slice tasks smaller and sharpen the recovery hints so failed attempts teach the next one; a task that needs more than ~2 phase attempts is usually carrying two problems.',
    });
  }
  return undefined;
};

const ruleFirstPass: Rule = (input) => {
  const { table, th } = input;
  if (table.first_pass_rate < th.first_pass_rate) {
    return finding({
      rule: 'R-FIRST-PASS',
      severity: 'high',
      title: 'First-attempt success is low',
      metric: 'first_pass_rate',
      value: table.first_pass_rate,
      threshold: th.first_pass_rate,
      evidence: summary(input, [
        `first_pass_rate ${(table.first_pass_rate * 100).toFixed(0)}% under the ${th.first_pass_rate * 100}% minimum`,
      ]),
      target: 'the red/green discipline (AGENTS guidance, host skill text)',
      action:
        'Raise red quality: the failing test must target one behavior and fail for the asserted reason; require the exact verification command in the red evidence.',
    });
  }
  return undefined;
};

const ruleGreen: Rule = (input) => {
  const { table, th } = input;
  if (table.green_failures_per_task > th.green_failures_per_task) {
    return finding({
      rule: 'R-GREEN',
      severity: 'medium',
      title: 'Green attempts fail repeatedly',
      metric: 'green_failures_per_task',
      value: table.green_failures_per_task,
      threshold: th.green_failures_per_task,
      evidence: summary(input, [
        `green_failures_per_task ${table.green_failures_per_task.toFixed(2)} over ${th.green_failures_per_task}`,
      ]),
      target: 'red quality (the failing test pinpoints the behavior)',
      action:
        'Make red tests precise — a green that needs several attempts means the red test under-specified the behavior or leaked setup assumptions.',
    });
  }
  return undefined;
};

const ruleRedRejections: Rule = (input) => {
  const { table, th } = input;
  if (table.red_rejections_per_task > th.red_rejections_per_task) {
    return finding({
      rule: 'R-RED-REJECT',
      severity: 'medium',
      title: 'Red evidence keeps being rejected',
      metric: 'red_rejections_per_task',
      value: table.red_rejections_per_task,
      threshold: th.red_rejections_per_task,
      evidence: summary(input, [
        `red_rejections_per_task ${table.red_rejections_per_task.toFixed(2)} over ${th.red_rejections_per_task}`,
      ]),
      target: 'the red classification gate (ADR-0018), environment setup',
      action:
        'Environment, compile and discovery failures are being spent as red attempts: check the test command and environment before the run, so red failures are real assertion failures.',
    });
  }
  return undefined;
};

const ruleReview: Rule = (input) => {
  const { table, th } = input;
  if (table.review_loops_per_run > th.review_loops_per_run) {
    return finding({
      rule: 'R-REVIEW',
      severity: 'medium',
      title: 'Review loops per run are high',
      metric: 'review_loops_per_run',
      value: table.review_loops_per_run,
      threshold: th.review_loops_per_run,
      evidence: summary(input, [
        `review_loops_per_run ${table.review_loops_per_run.toFixed(2)} over ${th.review_loops_per_run}`,
      ]),
      target: 'review findings feeding back into design (ADR-0032)',
      action:
        'Feed the recurring review-finding categories into the design phase: findings that repeat are design-stage defects.',
    });
  }
  return undefined;
};

const ruleBlocked: Rule = (input) => {
  const { table, th } = input;
  if (table.blocked_rate > th.blocked_rate) {
    return finding({
      rule: 'R-BLOCKED',
      severity: 'high',
      title: 'Tasks hit the attempt ceiling and block',
      metric: 'blocked_rate',
      value: table.blocked_rate,
      threshold: th.blocked_rate,
      evidence: summary(input, [
        `blocked_rate ${(table.blocked_rate * 100).toFixed(0)}% over ${(th.blocked_rate * 100).toFixed(0)}%`,
      ]),
      target: 'task slicing, verification environment',
      action:
        'Blocked tasks mean three same-gap failures: slice smaller, stabilize the environment, and stop spending attempts on the same gap (the stop-gate escalation exists for this).',
    });
  }
  return undefined;
};

const ruleStrength: Rule = (input) => {
  const { table, th } = input;
  if (table.strength_failures_per_task > th.strength_failures_per_task) {
    return finding({
      rule: 'R-STRENGTH',
      severity: 'low',
      title: 'Mutation strength fails often',
      metric: 'strength_failures_per_task',
      value: table.strength_failures_per_task,
      threshold: th.strength_failures_per_task,
      evidence: summary(input, [
        `strength_failures_per_task ${table.strength_failures_per_task.toFixed(2)} over ${th.strength_failures_per_task}`,
      ]),
      target: 'test-strength policy (ADR-0022)',
      action:
        'Surviving mutants are tests that do not pin behavior: add boundary and negative-path cases at red time, not after strength fails.',
    });
  }
  return undefined;
};

/** Rules in their fixed evaluation order; ties after the sort keep this order. */
const RULES: ReadonlyArray<Rule> = [
  ruleAttempts,
  ruleFirstPass,
  ruleGreen,
  ruleRedRejections,
  ruleReview,
  ruleBlocked,
  ruleStrength,
];

/** Deterministic rules: every threshold comparison and fix is fixed text. */
export function findFindings(
  table: Record<TuningMetric, number>,
  completedRuns: number,
  tasks: number,
  th: TuningThresholds,
): TuningFinding[] {
  const input: RuleInput = { table, th, completedRuns, tasks };
  const out: TuningFinding[] = [];
  for (const rule of RULES) {
    const found = rule(input);
    if (found !== undefined) out.push(found);
  }
  const order: Record<'high' | 'medium' | 'low', number> = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => order[a.severity] - order[b.severity] || b.excess - a.excess);
  return out;
}
