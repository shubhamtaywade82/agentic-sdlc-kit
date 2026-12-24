// packages/contracts/src/control-plane/strictness-resolution.ts
//
// Q2 (Nemesis, Dec 21): D5 extended to strictness. Where the strictness a
// route reports comes from (UEO-G1), and later the host TDD gate (UEO-G2):
//
//   - Trusted Kit config sets it, and is the only input that may choose a
//     looser mode than the default. With no valid Kit setting it is
//     `enforced` (fail closed), never `advisory`.
//   - A task may tighten it and never loosen it.
//   - A repository's own config is read the same way: it can tighten, and a
//     request to loosen is ignored and reported.
//
// Every request that was not honoured is returned, so the caller can report
// it instead of dropping it silently. Same shape as resolveCompletionGateMode.

import { STRICTNESS_MODES, type StrictnessMode } from './autonomy-vocabulary.js';

/** The strictness when trusted Kit config sets none. */
export const STRICTNESS_DEFAULT: StrictnessMode = 'enforced';

export type StrictnessSource = 'default' | 'kit' | 'task' | 'repo';

export interface StrictnessInputs {
  /** From trusted Kit config: the only input that may loosen the default. */
  readonly kit?: unknown;
  /** From the task: tighten only. */
  readonly task?: unknown;
  /** From the repository's own config (`.ai-kit/project.yml`): tighten only. */
  readonly repo?: unknown;
}

export interface IgnoredStrictnessRequest {
  readonly source: 'kit' | 'task' | 'repo';
  readonly requested: string;
  readonly why: 'invalid' | 'cannot_loosen';
}

export interface ResolvedStrictness {
  readonly mode: StrictnessMode;
  readonly source: StrictnessSource;
  readonly ignored: readonly IgnoredStrictnessRequest[];
}

/** Position in STRICTNESS_MODES, loosest first; -1 when the value is not a mode. */
function rank(value: unknown): number {
  return typeof value === 'string' ? STRICTNESS_MODES.indexOf(value as StrictnessMode) : -1;
}

export function resolveStrictness(inputs: StrictnessInputs): ResolvedStrictness {
  const ignored: IgnoredStrictnessRequest[] = [];
  let mode: StrictnessMode = STRICTNESS_DEFAULT;
  let source: StrictnessSource = 'default';
  if (inputs.kit !== undefined) {
    if (rank(inputs.kit) >= 0) [mode, source] = [inputs.kit as StrictnessMode, 'kit'];
    else ignored.push({ source: 'kit', requested: String(inputs.kit), why: 'invalid' });
  }
  for (const layer of ['task', 'repo'] as const) {
    const value = inputs[layer];
    if (value === undefined) continue;
    const wanted = rank(value);
    if (wanted < 0) ignored.push({ source: layer, requested: String(value), why: 'invalid' });
    else if (wanted > rank(mode)) [mode, source] = [value as StrictnessMode, layer];
    else if (wanted < rank(mode)) {
      ignored.push({ source: layer, requested: String(value), why: 'cannot_loosen' });
    }
  }
  return { mode, source, ignored };
}
