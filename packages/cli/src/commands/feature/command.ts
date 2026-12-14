// packages/cli/src/commands/feature/command.ts
//
// The `feature` command object. It parses the positional arguments, resolves
// the declared actor, and hands one Invocation to dispatch.

import path from 'node:path';
import { resolveDeclaredActor } from '../../application/human-only.js';
import type { Command, CommandContext, CommandResult } from '../types.js';
import { dispatch } from './dispatch.js';
import { formatHelp } from './help.js';
import { fail } from './output.js';
import type { FeatureCommandOptions, Invocation } from './types.js';

export function createFeatureCommand(opts: FeatureCommandOptions = {}): Command {
  return {
    name: 'feature',
    summary:
      'Drive the TDD feature workflow (spec -> plan -> red/green/refactor -> verify) or orchestrate it through an agent provider (run).',
    async run(ctx: CommandContext): Promise<CommandResult> {
      if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
        ctx.stdout(formatHelp());
        return { exitCode: 0 };
      }
      const positional = ctx.argv.filter((a) => !a.startsWith('-'));
      const featureId = positional[0];
      if (!featureId) {
        return fail(ctx, 'missing required feature identifier (e.g. FEATURE-001)');
      }
      // The kit cannot infer agent vs. human at the CLI boundary — a host
      // DECLARES itself via `--host <id>` or KIT_HOST, and the journal records
      // the declaration. Undeclared invocations are recorded as humans.
      const inv: Invocation = {
        ctx,
        root: path.resolve(ctx.cwd, '.'),
        featureId,
        action: positional[1] ?? 'auto',
        positional,
        isJson: ctx.argv.includes('--json'),
        actor: resolveDeclaredActor(ctx.argv),
      };
      return dispatch(inv, opts);
    },
  };
}

export const featureCommand: Command = createFeatureCommand();
