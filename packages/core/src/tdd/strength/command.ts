// packages/core/src/tdd/strength/command.ts
// The argv for one strength run, including the diff-scope file restriction.

import type { StrengthScope } from '@agentic-sdlc-kit/contracts';
import type { MutationToolSpec } from './types.js';

/**
 * Build the actual argv for a strength run, including diff-scope file
 * restriction. Exported for tests and for the doctor check that
 * explains what a strength run would execute.
 */
export function buildStrengthCommand(
  spec: MutationToolSpec,
  scope: StrengthScope,
  scopeFiles: readonly string[],
): readonly string[] {
  if (scope !== 'diff' || scopeFiles.length === 0) return [...spec.command];
  switch (spec.tool) {
    case 'stryker':
      return [...spec.command, '--mutate', scopeFiles.join(',')];
    case 'mutmut':
      return [...spec.command, '--paths-to-mutate', scopeFiles.join(',')];
    case 'mutant':
      return [...spec.command, '--use', scopeFiles.join(',')];
    case 'go-mutesting':
    case 'gremlins':
      // go-mutesting takes package paths, not file lists; the diff
      // scope maps onto the packages owning the changed files.
      return [
        ...spec.command,
        ...new Set(scopeFiles.map((f) => f.split('/')[0] ?? '').filter((p) => p !== '')),
      ];
    case 'cargo-mutants':
      return [...spec.command, '--file', scopeFiles.join(',')];
    case 'stryker-net':
      return [...spec.command, ...scopeFiles.flatMap((f) => ['--mutate', f])];
  }
}
