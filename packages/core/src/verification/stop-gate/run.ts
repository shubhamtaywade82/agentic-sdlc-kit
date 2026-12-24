// packages/core/src/verification/stop-gate/run.ts
//
// Stop-gate orchestration: fingerprint → read record → run checks →
// decide progress → persist the attempt. Never throws for a failing check
// (data, not error). Skip-if-unchanged keeps the gate quiet when the tree
// and commands are identical and both the last and current attempt passed.

import { Errors, type ProjectProfile, type Result } from '@agentic-sdlc-kit/contracts';
import { runPlannedChecks } from './checks.js';
import { sha256 } from './digest.js';
import { formatStopGateFeedback } from './feedback.js';
import { fingerprintTree } from './fingerprint.js';
import { stopGateCommands } from './plan.js';
import {
  failingCategories,
  newFailures,
  readStopGateBaseline,
  writeStopGateBaseline,
  type StopGateBaseline,
} from './baseline.js';
import { readStopGateRecord, stopGateRecordPath, writeStopGateRecord } from './record.js';
import type {
  StopGateCheckResult,
  StopGateOutcome,
  StopGateProgress,
  StopGateRecord,
} from './types.js';

/** Everything settling one attempt needs, gathered by runStopGate. */
interface Attempt {
  readonly projectRoot: string;
  readonly env: NodeJS.ProcessEnv;
  readonly fingerprint: string | null;
  readonly fingerprintUnchanged: boolean;
  readonly previous: StopGateRecord | null;
  readonly checks: readonly StopGateCheckResult[];
  readonly baseline: StopGateBaseline | null;
  readonly preexisting: StopGatePreexistingMode;
}

/** How failures already present at session start are treated (ADR-0052). */
export type StopGatePreexistingMode = 'advise' | 'block';

function nothingConfiguredOutcome(): StopGateOutcome {
  return {
    verdict: 'skipped',
    changed: false,
    fingerprint: null,
    checks: [],
    progress: null,
    attempts: 0,
    feedback: '',
  };
}

function buildRecord(
  fingerprint: string | null,
  outputDigest: string,
  attempts: number,
  passed: boolean,
): StopGateRecord {
  return {
    schemaVersion: 1,
    fingerprint,
    outputDigest,
    at: new Date().toISOString(),
    attempts,
    passed,
  };
}

/**
 * The same failure again, whatever was edited in between: the loop-breaker
 * must not reset just because the tree fingerprint follows file content.
 */
function repeatsFailure(a: Attempt, passed: boolean, outputDigest: string): boolean {
  const prev = a.previous;
  return !passed && prev !== null && !prev.passed && prev.outputDigest === outputDigest;
}

/**
 * Progress against the previous attempt. Returns null for a first pass
 * (nothing to name). The same-tree-both-passed case never reaches here:
 * settleAttempt returns the skip first.
 */
function decideProgress(
  a: Attempt,
  passed: boolean,
  outputDigest: string,
): StopGateProgress | null {
  const prev = a.previous;
  if (repeatsFailure(a, passed, outputDigest)) return 'stuck';
  if (a.fingerprintUnchanged && prev !== null) {
    if (!passed && !prev.passed) return 'progress';
    if (!passed) return 'regressed';
    return 'progress'; // passed after failures: recovery is progress
  }
  // Different tree that fails after a pass: also a regression to name.
  if (prev !== null && !passed && prev.passed) return 'regressed';
  if (prev === null && !passed) return 'first';
  return null;
}

/**
 * Same tree, same commands, both attempts passed: nothing changed, nothing
 * to say. The attempt is still recorded so the count stays accurate.
 */
async function skipUnchanged(
  a: Attempt,
  attempts: number,
  outputDigest: string,
): Promise<Result<StopGateOutcome>> {
  await writeStopGateRecord(
    a.projectRoot,
    buildRecord(a.fingerprint, outputDigest, attempts, true),
    a.env,
  );
  return {
    ok: true,
    value: {
      verdict: 'skipped',
      changed: false,
      fingerprint: a.fingerprint,
      checks: a.checks,
      progress: null,
      attempts,
      feedback: '',
    },
  };
}

/** True when the tree is still the one the session started on. */
function onSessionTree(a: Attempt): boolean {
  return a.baseline !== null && a.fingerprint !== null && a.baseline.fingerprint === a.fingerprint;
}

/**
 * Every failing category already failed on the session's starting tree, or
 * the agent has not changed that tree at all: the failure is the starting
 * point, not unfinished work.
 */
function onlyPreexisting(a: Attempt, passed: boolean): boolean {
  if (passed || a.preexisting !== 'advise') return false;
  if (onSessionTree(a)) return true;
  const added = newFailures(failingCategories(a.checks), a.baseline);
  return added !== null && added.length === 0;
}

/** The first run on the session's starting tree tells us what already failed there. */
async function learnBaseline(a: Attempt): Promise<void> {
  if (!onSessionTree(a) || a.baseline === null || a.baseline.failing !== null) return;
  const failing = failingCategories(a.checks);
  await writeStopGateBaseline(a.projectRoot, { ...a.baseline, failing }, a.env);
}

function verdictOf(a: Attempt, passed: boolean): StopGateOutcome['verdict'] {
  if (passed) return 'passed';
  return onlyPreexisting(a, passed) ? 'preexisting' : 'failed';
}

function attemptOutcome(
  a: Attempt,
  passed: boolean,
  outputDigest: string,
  attempts: number,
): StopGateOutcome {
  return {
    verdict: verdictOf(a, passed),
    changed: !a.fingerprintUnchanged,
    fingerprint: a.fingerprint,
    checks: a.checks,
    progress: decideProgress(a, passed, outputDigest),
    attempts,
    feedback: '',
  };
}

function recordFailure(a: Attempt, cause: unknown): Result<StopGateOutcome> {
  return {
    ok: false,
    error: Errors.internal(
      'cannot record the stop-gate attempt',
      { file: stopGateRecordPath(a.projectRoot, a.env) },
      cause,
    ),
  };
}

async function settleAttempt(a: Attempt): Promise<Result<StopGateOutcome>> {
  const passed = a.checks.every((c) => c.passed);
  const outputDigest = sha256(a.checks.map((c) => c.digest).join('\u0001'));
  const again = a.fingerprintUnchanged || repeatsFailure(a, passed, outputDigest);
  const attempts = again ? (a.previous?.attempts ?? 0) + 1 : 1;
  if (a.fingerprintUnchanged && a.previous !== null && passed && a.previous.passed) {
    return skipUnchanged(a, attempts, outputDigest);
  }
  const outcome = attemptOutcome(a, passed, outputDigest, attempts);
  const feedback = formatStopGateFeedback(outcome);
  try {
    await writeStopGateRecord(
      a.projectRoot,
      buildRecord(a.fingerprint, outputDigest, attempts, passed),
      a.env,
    );
    await learnBaseline(a);
  } catch (cause) {
    return recordFailure(a, cause);
  }
  return { ok: true, value: { ...outcome, feedback } };
}

/**
 * Run the stop gate. Returns the outcome and the feedback message;
 * NEVER throws for a failing check (data, not error), only for an
 * unreadable record file or an unwritable state dir.
 */
export async function runStopGate(
  profile: ProjectProfile,
  projectRoot: string,
  opts: { env?: NodeJS.ProcessEnv; timeoutMs?: number; sessionId?: string } = {},
): Promise<Result<StopGateOutcome>> {
  const env = opts.env ?? process.env;
  const preexisting: StopGatePreexistingMode = profile.stopGate?.preexisting ?? 'advise';
  const planned = stopGateCommands(profile);
  // Nothing configured is legitimate, not an error: the gate has nothing to say.
  if (planned.length === 0) return { ok: true, value: nothingConfiguredOutcome() };

  const fingerprint = await fingerprintTree(
    projectRoot,
    planned.map((p) => p.command),
    env,
  );
  const recordRes = await readStopGateRecord(projectRoot, env);
  if (!recordRes.ok) return recordRes;
  const previous = recordRes.value;
  const fingerprintUnchanged =
    fingerprint !== null && previous !== null && previous.fingerprint === fingerprint;

  const checksRes = await runPlannedChecks(planned, projectRoot, opts.timeoutMs);
  if (!checksRes.ok) return checksRes;
  return settleAttempt({
    projectRoot,
    env,
    fingerprint,
    fingerprintUnchanged,
    previous,
    checks: checksRes.value,
    baseline: await readStopGateBaseline(projectRoot, env, opts.sessionId),
    preexisting,
  });
}
