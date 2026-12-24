// packages/cli/src/commands/mod-profile.ts
//
// `kit mod-profile <preset> [--dry-run]`: installs or enables the mods an
// agentic-mods preset lists, in Claude Code. Human-only (ADR-0040).

import type { Command, CommandContext, CommandResult } from './types.js';
import {
  ModProfileError,
  applyModProfile,
  presetsDir,
} from '../application/bootstrap/mod-profile.js';

const USAGE = 'Usage: kit mod-profile <preset> [--dry-run]\n';

export const modProfileCommand: Command = {
  name: 'mod-profile',
  summary: 'Apply an agentic-mods preset in Claude Code.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const preset = ctx.argv.find((a) => !a.startsWith('-'));
    if (!preset) {
      ctx.stderr(`kit mod-profile: missing preset\n${USAGE}`);
      return { exitCode: 1, message: 'missing preset' };
    }
    try {
      const result = applyModProfile(presetsDir(), preset, {
        dryRun: ctx.argv.includes('--dry-run'),
      });
      ctx.stdout(JSON.stringify({ preset, ...result }, null, 2) + '\n');
      return { exitCode: 0 };
    } catch (error) {
      if (!(error instanceof ModProfileError)) throw error;
      ctx.stderr(`kit mod-profile: ${error.message}\n`);
      return { exitCode: 1, message: error.message };
    }
  },
};
