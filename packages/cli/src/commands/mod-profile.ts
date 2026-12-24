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

const USAGE = 'Usage: kit mod-profile <preset> [--dry-run]';
const SWITCHES: readonly string[] = ['--dry-run'];

interface ProfileArgs {
  readonly preset: string;
  readonly dryRun: boolean;
}

/** The preset and the dry-run switch, or the usage error: every other argument is refused before anything runs. */
function parseArgs(argv: readonly string[]): ProfileArgs | string {
  const unknown = argv.find((token) => token.startsWith('-') && !SWITCHES.includes(token));
  if (unknown !== undefined) return `unknown argument: ${unknown}`;
  const presets = argv.filter((token) => !token.startsWith('-'));
  if (presets.length === 0) return 'missing preset';
  if (presets.length > 1) return `unexpected argument: ${presets[1]}`;
  return { preset: presets[0]!, dryRun: argv.includes('--dry-run') };
}

export const modProfileCommand: Command = {
  name: 'mod-profile',
  summary: 'Apply an agentic-mods preset in Claude Code.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(`${USAGE}\n`);
      return { exitCode: 0 };
    }
    const args = parseArgs(ctx.argv);
    if (typeof args === 'string') {
      ctx.stderr(`kit mod-profile: ${args}\n${USAGE}\n`);
      return { exitCode: 1 };
    }
    try {
      const result = applyModProfile(presetsDir(), args.preset, { dryRun: args.dryRun });
      ctx.stdout(JSON.stringify({ preset: args.preset, ...result }, null, 2) + '\n');
      return { exitCode: 0 };
    } catch (error) {
      if (!(error instanceof ModProfileError)) throw error;
      ctx.stderr(`kit mod-profile: ${error.message}\n`);
      return { exitCode: 1 };
    }
  },
};
