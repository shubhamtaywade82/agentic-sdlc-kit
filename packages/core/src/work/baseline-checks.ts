// packages/core/src/work/baseline-checks.ts
//
// Baseline verification record (D3-WRK-02): which configured checks already
// failed before work began, so the final report can tell a pre-existing
// failure from one the change introduced. The distinction is per configured
// check (category and argv), not per individual test inside a check.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Check, VerificationReport } from '@agentic-sdlc-kit/contracts';
import { parseProfileYaml } from '../project-profile/serializer.js';
import { ProcessVerificationRunner } from '../verification/process-runner.js';

export interface BaselineChecks {
  /** Failed check identities on the starting tree; null when the baseline could not be established. */
  readonly failed: readonly string[] | null;
  readonly limitation?: string;
}

export type BaselineFailureOrigin = 'preexisting' | 'introduced' | 'unknown';

export interface BaselineFailure {
  readonly id: string;
  readonly command: readonly string[];
  readonly origin: BaselineFailureOrigin;
}

export interface BaselineComparison {
  readonly baseline: 'recorded' | 'unavailable' | 'missing';
  readonly limitation?: string;
  readonly failures: readonly BaselineFailure[];
}

/** One configured check's identity: its category id and exact argv. */
export function checkKey(check: Pick<Check, 'id' | 'command'>): string {
  return `${check.id}|${(check.command ?? []).join(' ')}`;
}

/**
 * Runs the profile's configured checks on the starting tree and records which
 * failed. A missing or unreadable profile is a recorded limitation, not a pass.
 */
export async function runBaselineChecks(projectRoot: string): Promise<BaselineChecks> {
  let yaml: string;
  try {
    yaml = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
  } catch {
    return { failed: null, limitation: 'no .ai-kit/project.yml: baseline checks were not run' };
  }
  const profile = parseProfileYaml(yaml);
  if (!profile.ok) {
    return { failed: null, limitation: `profile unreadable: ${profile.error.message}` };
  }
  const run = await new ProcessVerificationRunner().run(profile.value, { cwd: projectRoot });
  if (!run.ok) {
    return { failed: null, limitation: `baseline checks failed to run: ${run.error.message}` };
  }
  if (run.value.checks.length === 0) {
    return { failed: null, limitation: 'no verification commands configured' };
  }
  return { failed: run.value.checks.filter((c) => c.status === 'failed').map(checkKey) };
}

function baselineState(
  baseline: BaselineChecks | null | undefined,
): BaselineComparison['baseline'] {
  if (baseline === null || baseline === undefined) return 'missing';
  return baseline.failed === null ? 'unavailable' : 'recorded';
}

function originOf(
  check: Check,
  state: BaselineComparison['baseline'],
  failedBefore: ReadonlySet<string>,
): BaselineFailureOrigin {
  if (state !== 'recorded') return 'unknown';
  return failedBefore.has(checkKey(check)) ? 'preexisting' : 'introduced';
}

/** Classifies every failed check in the final report against the baseline record. */
export function compareVerificationToBaseline(
  report: VerificationReport,
  baseline: BaselineChecks | null | undefined,
): BaselineComparison {
  const state = baselineState(baseline);
  const failedBefore = new Set(baseline?.failed ?? []);
  const failures = report.checks
    .filter((c) => c.status === 'failed')
    .map((c) => ({
      id: c.id,
      command: c.command ?? [],
      origin: originOf(c, state, failedBefore),
    }));
  return {
    baseline: state,
    ...(baseline?.limitation !== undefined ? { limitation: baseline.limitation } : {}),
    failures,
  };
}
