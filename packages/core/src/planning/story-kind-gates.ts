// packages/core/src/planning/story-kind-gates.ts
//
// PORT-9 (ADR-0041): the dynamic gate set, derived from the plan's
// declared story kind. One function computes the findings so
// validate-plan and any future caller cannot disagree: the same
// frozen numbers in STORY_KIND_RULES, the same messages, and —
// because the criteria lock (PORT-1) freezes the plan at grooming —
// the gates cannot be relaxed mid-story by re-declaring the kind.
//
// Errors refuse validation (a plan whose evidence is missing is not
// a plan yet); the verdicts are the honest ones: what fired, which
// kind, where the evidence belongs.

import {
  STORY_KIND_RULES,
  type ImplementationPlan,
  type StoryKind,
  type StoryKindGateFinding,
} from '@agentic-sdlc-kit/contracts';

export interface StoryKindGateResult {
  /** The declared kind, when present. */
  readonly kind: StoryKind | null;
  /** Gate breaches: validation must fail when non-empty. */
  readonly findings: ReadonlyArray<StoryKindGateFinding>;
  /** Human-readable summary lines for the validator's success output. */
  readonly summary: ReadonlyArray<string>;
}

export function evaluateStoryKindGates(plan: ImplementationPlan): StoryKindGateResult {
  const kind = plan.storyKind ?? null;
  if (kind === null || kind === undefined) {
    return {
      kind: null,
      findings: [],
      summary: ['story kind: undeclared — the kind gates are skipped (declare storyKind to enable them)'],
    };
  }
  const rules = STORY_KIND_RULES[kind];
  const findings: StoryKindGateFinding[] = [];
  const summary: string[] = [`story kind: ${kind}`];

  // Footprint: the union of likelyFiles across tasks (a file two tasks
  // touch counts once) — the honest measure of the blast radius.
  const files = new Set<string>();
  for (const t of plan.tasks) {
    for (const f of t.likelyFiles) files.add(f);
  }
  if (files.size > rules.maxLikelyFiles) {
    findings.push({
      gate: 'footprint',
      kind,
      message: `footprint: ${files.size} likely files exceeds the ${rules.maxLikelyFiles}-file cap for a ${kind} (re-declare the kind, or slice the plan)`,
    });
  } else {
    summary.push(`footprint: ${files.size}/${rules.maxLikelyFiles} likely files`);
  }

  if (plan.tasks.length > rules.maxTasks) {
    findings.push({
      gate: 'tasks',
      kind,
      message: `tasks: ${plan.tasks.length} tasks exceeds the ${rules.maxTasks}-task cap for a ${kind} (a ${kind} that needs more is a feature — re-declare the kind)`,
    });
  } else {
    summary.push(`tasks: ${plan.tasks.length}/${rules.maxTasks}`);
  }

  if (rules.requiresRootCause && (plan.rootCause ?? '').trim().length < 60) {
    findings.push({
      gate: 'root-cause',
      kind,
      message: 'root-cause: a bugfix plan must carry a rootCause of at least 60 characters — why the defect exists, not what it does (fixing a symptom without the cause is the classic bugfix failure)',
    });
  } else if (rules.requiresRootCause) {
    summary.push('root cause: declared');
  }

  if (rules.requiresTestsToChange && (plan.testsToChange ?? []).length === 0) {
    findings.push({
      gate: 'tests-to-change',
      kind,
      message: 'tests-to-change: a change plan must list the existing tests whose expectation this story legitimately changes (an expectation edit that is not listed here is test tampering when the phase gates check it)',
    });
  } else if (rules.requiresTestsToChange) {
    summary.push(`tests to change: ${plan.testsToChange?.length ?? 0} listed`);
  }

  if (rules.requiresBeforeAfterChecks && (plan.checksBefore ?? '').trim().length === 0) {
    findings.push({
      gate: 'before-after-checks',
      kind,
      message: 'before-after-checks: a refactor plan must record the passing checks BEFORE the move (checksBefore) — "the tests fail because the code moved" is not a red, it is a broken refactor',
    });
  } else if (rules.requiresBeforeAfterChecks) {
    summary.push('checks before: recorded');
  }

  if (findings.length === 0) summary.push(`gate set satisfied — ${rules.gateNote}`);
  return { kind, findings, summary };
}
