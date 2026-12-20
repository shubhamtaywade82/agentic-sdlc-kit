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
//   - Warn refuses exactly what enforce refuses (Nemesis, Dec 20, review B1 on
//     #380): failed or stale verification never passes. Warn only marks the
//     refusal as `warned`, so a gate can report it at warning level.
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
  const ignored: IgnoredModeRequest[] = [];
  let mode: CompletionGateMode = 'enforce';
  let source: CompletionGateModeSource = 'default';
  if (inputs.kit !== undefined) {
    const kit = CompletionGateModeSchema.safeParse(inputs.kit);
    if (kit.success) [mode, source] = [kit.data, 'kit'];
    else ignored.push({ source: 'kit', requested: String(inputs.kit), why: 'invalid' });
  }
  for (const layer of ['task', 'repo'] as const) {
    const value = inputs[layer];
    if (value === undefined) continue;
    const parsed = CompletionGateModeSchema.safeParse(value);
    if (!parsed.success) ignored.push({ source: layer, requested: String(value), why: 'invalid' });
    else if (parsed.data === 'enforce' && mode === 'warn') [mode, source] = ['enforce', layer];
    else if (parsed.data === 'warn' && mode === 'enforce') {
      ignored.push({ source: layer, requested: 'warn', why: 'cannot_loosen' });
    }
  }
  return { mode, source, ignored };
}

export interface CompletionGateDecision {
  readonly allowed: boolean;
  /** True when warn mode refused a check: the same refusal, reported at warning level. */
  readonly warned: boolean;
  readonly reason: 'ok' | CompletionVerdictRefusal;
}

export function applyCompletionGateMode(check: CompletionVerdictCheck, mode: CompletionGateMode): CompletionGateDecision {
  if (check.ok) return { allowed: true, warned: false, reason: 'ok' };
  return { allowed: false, warned: mode === 'warn', reason: check.reason };
}
