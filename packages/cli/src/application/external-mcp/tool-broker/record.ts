import { createHash } from 'node:crypto';
import type { ExternalExecutionReason, ExternalExecutionStatus } from '@agentic-sdlc-kit/contracts';
import { digestOf } from '../canonical.js';
import { appendExecution } from '../execution-recorder.js';
import type { Attempt, ExternalCallResult } from './types.js';

/**
 * Recorded in place of an argument digest that could not be computed. The text starts with a NUL byte,
 * which canonical JSON never produces, so no serialisable argument can share this digest.
 */
export const UNSERIALISABLE_HASH = createHash('sha256')
  .update('\u0000unserialisable-arguments', 'utf8')
  .digest('hex');

/** The digest of the arguments, or null when they cannot be serialised (a cycle, a BigInt). */
export function digestOrNull(args: unknown): string | null {
  try {
    return digestOf(args ?? null);
  } catch {
    return null;
  }
}

export async function record(
  projectRoot: string,
  attempt: Attempt,
  fields: Record<string, unknown>,
): Promise<boolean> {
  try {
    const entry = { ...attempt, ts: new Date().toISOString(), ...fields };
    await appendExecution(projectRoot, entry as Parameters<typeof appendExecution>[1]);
    return true;
  } catch {
    return false;
  }
}

/** Writes one refusal record. If that write fails, the call is still refused, and the intended outcome is kept. */
export async function refuse(
  projectRoot: string,
  attempt: Attempt,
  status: ExternalExecutionStatus,
  reason: ExternalExecutionReason,
): Promise<ExternalCallResult> {
  if (await record(projectRoot, attempt, { status, reason })) {
    return { executionId: attempt.executionId, status, reason, recorded: true };
  }
  return {
    executionId: attempt.executionId,
    status: 'denied',
    reason: 'record_failed',
    recorded: false,
    intended: { status, reason },
  };
}
