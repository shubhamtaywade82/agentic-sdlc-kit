// tools/ci-agent/src/review/gate.ts
//
// The review gate: deterministic preconditions checked before any model call, because AI reviews
// cost money. Automatic, manual and comment-triggered requests all pass through it, with no bypass.
// It collects every failing reason so a skip explains itself.

import type { CheckRun } from '../github.js';
import type { ReviewKind } from './request.js';

export type GateCode =
  | 'closed'
  | 'draft'
  | 'fork'
  | 'skip-label'
  | 'no-checks'
  | 'checks-pending'
  | 'checks-failing'
  | 'already-reviewed'
  | 'over-budget';

export interface GateReason {
  readonly code: GateCode;
  readonly detail: string;
}

export interface GateInput {
  readonly kind: ReviewKind;
  readonly repo: string;
  readonly pr: {
    readonly state: string;
    readonly draft: boolean;
    readonly headSha: string;
    readonly headRepo: string | undefined;
    readonly labels: ReadonlyArray<string>;
    readonly changedLines?: number;
  };
  readonly checks: ReadonlyArray<CheckRun>;
  /** The review's own check names, excluded from "all other checks". Case-insensitive. */
  readonly selfChecks: ReadonlyArray<string>;
  readonly reviewedHeads: ReadonlyArray<{ readonly kind: string; readonly sha: string }>;
  readonly skipLabel: string;
  /** Optional cap on additions + deletions. Unset means no size limit. */
  readonly maxChangedLines?: number;
}

export interface GateDecision {
  readonly run: boolean;
  readonly reasons: ReadonlyArray<GateReason>;
}

// A skipped or neutral check did not fail; anything else that is not success did.
const PASSING = new Set(['success', 'skipped', 'neutral']);

export function otherChecks(checks: ReadonlyArray<CheckRun>, selfChecks: ReadonlyArray<string>): CheckRun[] {
  const self = new Set(selfChecks.map((n) => n.toLowerCase()));
  return checks.filter((c) => !self.has(c.name.toLowerCase()));
}

function prReasons(input: GateInput): GateReason[] {
  const { pr } = input;
  const reasons: GateReason[] = [];
  if (pr.state !== 'open') reasons.push({ code: 'closed', detail: `the PR is ${pr.state}` });
  if (pr.draft) reasons.push({ code: 'draft', detail: 'the PR is a draft' });
  if (pr.headRepo !== input.repo) reasons.push({ code: 'fork', detail: `the head is from ${pr.headRepo ?? 'an unknown repository'}` });
  if (pr.labels.includes(input.skipLabel)) reasons.push({ code: 'skip-label', detail: `the PR has the ${input.skipLabel} label` });
  if (input.maxChangedLines !== undefined && (pr.changedLines ?? 0) > input.maxChangedLines) {
    reasons.push({ code: 'over-budget', detail: `${pr.changedLines} changed lines exceed the ${input.maxChangedLines}-line budget` });
  }
  return reasons;
}

function checkReasons(input: GateInput): GateReason[] {
  const others = otherChecks(input.checks, input.selfChecks);
  if (others.length === 0) return [{ code: 'no-checks', detail: 'no other checks have run on the head commit yet' }];
  const pending = others.filter((c) => c.status !== 'completed').map((c) => c.name);
  const failing = others.filter((c) => c.status === 'completed' && !PASSING.has(c.conclusion ?? '')).map((c) => `${c.name} (${c.conclusion ?? 'no conclusion'})`);
  const reasons: GateReason[] = [];
  if (pending.length > 0) reasons.push({ code: 'checks-pending', detail: `still running: ${pending.join(', ')}` });
  if (failing.length > 0) reasons.push({ code: 'checks-failing', detail: `not green: ${failing.join(', ')}` });
  return reasons;
}

export function evaluateReviewGate(input: GateInput): GateDecision {
  const reasons = [...prReasons(input), ...checkReasons(input)];
  if (input.reviewedHeads.some((r) => r.kind === input.kind && r.sha === input.pr.headSha)) {
    reasons.push({ code: 'already-reviewed', detail: `a ${input.kind} review already exists for ${input.pr.headSha.slice(0, 7)}` });
  }
  return { run: reasons.length === 0, reasons };
}

const MARKER = /<!-- ci-agent-review kind=([a-z]+) sha=([0-9a-f]{40}) -->/g;

/** Hidden marker appended to every posted review, so the same head is never reviewed twice. */
export function reviewMarker(kind: ReviewKind, sha: string): string {
  return `<!-- ci-agent-review kind=${kind} sha=${sha} -->`;
}

export function parseReviewMarkers(bodies: ReadonlyArray<string | null>): Array<{ kind: string; sha: string }> {
  return bodies.flatMap((b) => [...(b ?? '').matchAll(MARKER)].map((m) => ({ kind: m[1] ?? '', sha: m[2] ?? '' })));
}
