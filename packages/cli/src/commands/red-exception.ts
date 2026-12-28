// packages/cli/src/commands/red-exception.ts
//
// `kit red-exception <feature-id> <task-id> --by <name> --reason <text>` (SPEC §7.6, ADR-0060 Amendment 7).
// The line a user types where the host cannot show the form of `kit_approve_red_exception`. The user writes
// the approver and the reason, so an agent call is refused even when the user approved it in the host.

import { escapeControls, recordRedException, validateFeatureId } from '@agentic-sdlc-kit/core';
import { refuseAgent } from '../application/human-only.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = `Usage: kit red-exception <feature-id> <task-id> --by <name> --reason <text>

  HUMAN-ONLY: let a task go on without a failing test first. The exception,
  its approver and its reason go into the run state and the journal.

  --by <name>       who approves it
  --reason <text>   why the test cannot fail first

  Exit codes: 0 recorded, 1 nothing recorded, 3 called by an agent host.
`;

const VALUE_FLAGS = ['--by', '--reason', '--host'];

// The message can quote a task id or a declared host, and it reaches the terminal.
function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  const shown = escapeControls(message);
  ctx.stderr(`kit red-exception: ${shown}\n`);
  return { exitCode, message: shown };
}

function valueOf(argv: readonly string[], flag: string): string | null {
  const at = argv.indexOf(flag);
  const value = at < 0 ? '' : (argv[at + 1] ?? '').trim();
  // `<your name>` is what the line Kit shows has in this place.
  return value === '' || value.startsWith('--') || /^<.*>$/.test(value) ? null : value;
}

export const redExceptionCommand: Command = {
  name: 'red-exception',
  summary: 'Human-only: approve a Red exception for a task (SPEC §7.6).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const { argv } = ctx;
    if (argv.includes('--help') || argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const refusal = refuseAgent('red-exception', ctx);
    if (refusal !== null) return fail(ctx, refusal, 3);

    const [featureId, taskId, extra] = argv.filter((a, i) => !a.startsWith('-') && !VALUE_FLAGS.includes(argv[i - 1] ?? ''));
    if (featureId === undefined || taskId === undefined) return fail(ctx, `name a feature and a task\n${USAGE}`);
    if (extra !== undefined) return fail(ctx, `put quotes around a name or reason with spaces: '${extra}' stands alone (nothing recorded)`);
    const idCheck = validateFeatureId(featureId);
    if (!idCheck.ok) return fail(ctx, idCheck.error.message);
    const approvedBy = valueOf(argv, '--by');
    const reason = valueOf(argv, '--reason');
    if (approvedBy === null) return fail(ctx, '--by needs your name (nothing recorded)');
    if (reason === null) return fail(ctx, '--reason needs your reason (nothing recorded)');

    const actor = { kind: 'human' } as const;
    const recorded = await recordRedException({ projectRoot: ctx.cwd, featureId, taskId, approvedBy, reason, actor });
    if (!recorded.ok) return fail(ctx, recorded.error.message);
    ctx.stdout(`Red exception recorded for ${featureId}/${taskId}, approved by ${escapeControls(approvedBy)}.\n`);
    return { exitCode: 0 };
  },
};
