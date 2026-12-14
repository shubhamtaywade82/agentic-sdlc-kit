// packages/cli/src/commands/code-intelligence/command.ts
//
// The `codeintel` command: subcommand dispatch over setup, doctor and list.

import path from 'node:path';
import { loadPacks } from '../../application/first-party-packs.js';
import type { Command, CommandContext, CommandResult } from '../types.js';
import { list, setup } from './actions.js';
import { doctor } from './doctor.js';
import { USAGE } from './shared.js';

export const codeIntelCommand: Command = {
  name: 'codeintel',
  summary: 'Connect a repository to the code-intelligence provider a stack pack contributes (kit codeintel setup | doctor | list).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || ctx.argv.length === 0) {
      ctx.stdout(USAGE);
      return { exitCode: ctx.argv.length === 0 ? 2 : 0 };
    }
    if (ctx.argv[0] === 'list') {
      const load = await loadPacks(path.resolve(ctx.cwd));
      return list(ctx, load);
    }
    const load = await loadPacks(path.resolve(ctx.cwd));
    if (ctx.argv[0] === 'setup') return setup(ctx, load);
    if (ctx.argv[0] === 'doctor') return doctor(ctx, load);
    ctx.stderr(`kit codeintel: unknown subcommand '${ctx.argv[0]}'\n${USAGE}`);
    return { exitCode: 2 };
  },
};
