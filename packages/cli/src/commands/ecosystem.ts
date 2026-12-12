// packages/cli/src/commands/ecosystem.ts
//
// `kit ecosystem status [--json]`: read-only report of how this kit is linked to the other tools.
// It changes nothing on disk and starts no process. `--json` prints the ecosystem-status/1 contract
// that hosts and the Claude Code mod consume. The snapshot itself is built once, in application/ecosystem,
// and is the same one the `kit_ecosystem_status` agent tool returns.

import { ecosystemSnapshot } from '../application/ecosystem/snapshot.js';
import { formatEcosystemStatus } from '../application/ecosystem/status.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = 'Usage: kit ecosystem status [--json]\n';

export const ecosystemCommand: Command = {
  name: 'ecosystem',
  summary: 'Show how this kit is linked to memory, repository intelligence and the Claude mod.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const [sub, ...flags] = ctx.argv;
    if (sub !== 'status' || flags.some((f) => f !== '--json')) {
      ctx.stderr(USAGE);
      return { exitCode: 2, message: 'kit ecosystem: expected `status [--json]`' };
    }
    const status = await ecosystemSnapshot(ctx.cwd);
    ctx.stdout(flags.includes('--json') ? `${JSON.stringify(status, null, 2)}\n` : formatEcosystemStatus(status));
    return { exitCode: 0 };
  },
};
