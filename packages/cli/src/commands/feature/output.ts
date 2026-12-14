// packages/cli/src/commands/feature/output.ts
//
// The two refusal shapes of the feature command. Both write the message to
// stderr with the command prefix; they differ only in exit code: 1 is a
// failed action, 3 is a blocked run that needs the human or a provider.

import type { CommandContext, CommandResult } from '../types.js';

export function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit feature: ${message}\n`);
  return { exitCode: 1, message };
}

export function blocked(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit feature: ${message}\n`);
  return { exitCode: 3, message };
}
