// packages/cli/src/commands/mod-profile.ts

import type { Command, CommandContext, CommandResult } from './types.js';
import { applyModProfile } from '../application/bootstrap/mod-profile.js';
import type { HostId } from '../application/bootstrap/host-detection.js';

export const modProfileCommand: Command = {
  name: 'mod-profile',
  summary: 'Apply an agentic-mods profile.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout('Usage: kit mod profile <profile> [--dry-run] [--json]\n');
      return { exitCode: 0 };
    }
    const profile = ctx.argv.find((a) => !a.startsWith('-'));
    if (!profile) {
      ctx.stderr('kit mod profile: missing profile\n');
      return { exitCode: 1, message: 'missing profile' };
    }
    const dryRun = ctx.argv.includes('--dry-run');
    const host = ctx.argv.includes('--host') ? ctx.argv[ctx.argv.indexOf('--host') + 1] : undefined;
    const resolvedHost = host ?? 'claude-code';
    const result = await applyModProfile(profile, { dryRun, host: resolvedHost as HostId });
    ctx.stdout(JSON.stringify(result, null, 2) + '\n');
    return { exitCode: 0 };
  },
};
