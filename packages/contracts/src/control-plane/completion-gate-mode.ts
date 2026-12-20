// packages/contracts/src/control-plane/completion-gate-mode.ts
//
// D5 (Nemesis, Dec 20): where a completion gate's enforce/warn mode comes
// from, and what each mode does with a verdict check.
//
//   - Trusted Kit config sets the mode. With no valid Kit setting the mode
//     is `enforce` (fail closed).
//   - A task may tighten it (warn → enforce) and never loosen it.
//   - A repository's own config is read the same way: it can tighten, and
//     a request to loosen is ignored and reported.
//   - A Kit-bound completion with Kit unreachable is refused in every mode.
//
// Every ignored request is returned, so the gate can log what it refused
// to honour instead of dropping it silently.

import { z } from 'zod';
import type { CompletionVerdictCheck, CompletionVerdictRefusal } from './completion-verdict-verify.js';

export const CompletionGateModeSchema = z.enum(['enforce', 'warn']);
export type CompletionGateMode = z.infer<typeof CompletionGateModeSchema>;

export type CompletionGateModeSource = 'default' | 'kit' | 'task' | 'repo';

export interface CompletionGateModeInputs {
  /** From trusted Kit config: the only input that may choose `warn`. */
  readonly kit?: unknown;
  /** From the task's Kit contract: tighten only. */
  readonly task?: unknown;
  /** From the repository's own config: tighten only. */
  readonly repo?: unknown;
}

export interface IgnoredModeRequest {
  readonly source: 'kit' | 'task' | 'repo';
  readonly requested: string;
  readonly why: 'invalid' | 'cannot_loosen';
}

export interface ResolvedCompletionGateMode {
  readonly mode: CompletionGateMode;
  readonly source: CompletionGateModeSource;
  readonly ignored: readonly IgnoredModeRequest[];
}

export function resolveCompletionGateMode(inputs: CompletionGateModeInputs): ResolvedCompletionGateMode {
  // RED STUB (TK-01): whichever layer asks last wins, so a repo can loosen.
  const asked = inputs.repo ?? inputs.task ?? inputs.kit;
  const mode = asked === 'warn' ? 'warn' : 'enforce';
  return { mode, source: 'repo', ignored: [] };
}

export interface CompletionGateDecision {
  readonly allowed: boolean;
  /** True when warn mode let a failed check through; the gate must surface it. */
  readonly warned: boolean;
  readonly reason: 'ok' | CompletionVerdictRefusal;
}

export function applyCompletionGateMode(check: CompletionVerdictCheck, mode: CompletionGateMode): CompletionGateDecision {
  // RED STUB (TK-01): warn lets everything through.
  if (check.ok || mode === 'warn') return { allowed: true, warned: false, reason: 'ok' };
  return { allowed: false, warned: false, reason: check.reason };
}
