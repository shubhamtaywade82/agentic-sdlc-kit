// packages/core/src/tdd/strength/tool-spec.ts
// Stack → mutation tool resolution.

import { STACK_ALIASES } from '../../stacks/stack-commands.js';
import type { MutationToolSpec } from './types.js';

/**
 * Resolve the mutation tool for a detected stack. Returns undefined
 * for stacks without an adapter — the caller reports honestly that
 * strength is unsupported, never silently skips it.
 */
export function mutationToolForStack(
  stack: string,
  opts: { packageManager?: string } = {},
): MutationToolSpec | undefined {
  const canonical = STACK_ALIASES[stack] ?? stack;
  const pm = opts.packageManager ?? 'pnpm';
  switch (canonical) {
    case 'node-typescript':
    case 'react-typescript': {
      // pnpm exec runs the local install; npm/yarn/bun need exec/run forms.
      const exec = pm === 'npm' ? ['npm', 'exec'] : pm === 'yarn' ? ['yarn', 'exec'] : [pm, 'exec'];
      return { tool: 'stryker', command: [...exec, 'stryker', 'run'] };
    }
    case 'python':
      return { tool: 'mutmut', command: ['mutmut', 'run'] };
    case 'ruby':
    case 'ruby-rails':
      return { tool: 'mutant', command: ['bundle', 'exec', 'mutant', 'run'] };
    case 'go':
      return { tool: 'go-mutesting', command: ['go-mutesting', './...'] };
    case 'rust':
      return { tool: 'cargo-mutants', command: ['cargo', 'mutants'] };
    case 'dotnet':
      return { tool: 'stryker-net', command: ['dotnet', 'stryker'] };
    default:
      return undefined;
  }
}
