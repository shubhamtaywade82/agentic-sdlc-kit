// packages/cli/src/commands/config.ts

import path from 'node:path';
import type { Command, CommandContext, CommandResult } from './types.js';
import { generateConfig } from '../application/bootstrap/config-generator.js';

export const configCommand: Command = {
  name: 'config',
  summary: 'Generate or inspect repository configuration.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv[0];
    if (sub === 'init') {
      const root = path.resolve(ctx.cwd, ctx.argv.includes('--dir') ? ctx.argv[ctx.argv.indexOf('--dir') + 1]! : '.');
      const mode = ctx.argv.includes('--mode') && ctx.argv[ctx.argv.indexOf('--mode') + 1] === 'enforce' ? 'enforce' : 'warn';
      const force = ctx.argv.includes('--force');
      const dryRun = ctx.argv.includes('--dry-run');
      const result = await generateConfig(root, { mode, force, dryRun });
      ctx.stdout(JSON.stringify(result, null, 2) + '\n');
      return { exitCode: 0 };
    }
    ctx.stderr('Usage: kit config init [--mode warn|enforce] [--force] [--dry-run] [--json]\n');
    return { exitCode: 1, message: 'unknown config subcommand' };
  },
};
