// packages/core/src/verification/stop-gate/digest.ts
//
// Digest primitives shared by fingerprinting, check results and feedback.

import { createHash } from 'node:crypto';
import { STOP_GATE_FEEDBACK_CAP } from './types.js';

/** SHA-256 hex of a string. */
export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Bound a check's output to the feedback budget, keeping the TAIL (the
 * failure summary lives at the end of test/lint/typecheck output).
 */
export function capOutput(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= STOP_GATE_FEEDBACK_CAP) return trimmed;
  return `[…]\n${trimmed.slice(-STOP_GATE_FEEDBACK_CAP)}`;
}
