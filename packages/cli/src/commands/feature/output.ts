// packages/cli/src/commands/feature/output.ts
//
// The two refusal shapes of the feature command. Both write the message to
// stderr with the command prefix; they differ only in exit code: 1 is a
// failed action, 3 is a blocked run that needs the human or a provider.

import { escapeControls } from '../../output/index.js';
import type { CommandContext, CommandResult } from '../types.js';

/**
 * Multi-line text (refusals, progress, run messages): an indented continuation cannot pass for a
 * line of its own.
 */
export function printable(message: string): string {
  return message
    .split('\n')
    .map((line, index) =>
      index === 0 || line === '' ? escapeControls(line) : `  ${escapeControls(line)}`,
    )
    .join('\n');
}

export function fail(ctx: CommandContext, message: string): CommandResult {
  const printed = printable(message);
  ctx.stderr(`kit feature: ${printed}\n`);
  return { exitCode: 1, message: printed };
}

export function blocked(ctx: CommandContext, message: string): CommandResult {
  const printed = printable(message);
  ctx.stderr(`kit feature: ${printed}\n`);
  return { exitCode: 3, message: printed };
}
