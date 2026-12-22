// packages/cli/src/commands/catalog.ts
//
// `kit catalog <root> [--max-depth N] [--json]`
//
// Discover and display the repository catalog: components, stacks,
// relationships, and capabilities across a directory tree.

import path from 'node:path';
import { discoverRepositoryCatalog, formatCatalog } from '../application/work/catalog-discovery.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit catalog [root] [--max-depth N] [--json]',
  '',
  'Discover components, stacks, relationships, and capabilities across a directory tree.',
  'Defaults to the current directory.',
].join('\n');

export const catalogCommand: Command = {
  name: 'catalog',
  summary: 'Discover repository catalog: components, stacks, relationships, capabilities.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const argv = ctx.argv;
    if (argv.includes('--help') || argv.includes('-h')) {
      ctx.stdout(`${USAGE}\n`);
      return { exitCode: 0 };
    }

    let root = ctx.cwd;
    let maxDepth: number | undefined;
    let json = false;

    for (let i = 0; i < argv.length; i += 1) {
      const arg = argv[i]!;
      if (arg === '--json') json = true;
      else if (arg === '--max-depth') {
        const val = argv[i + 1];
        if (val !== undefined && !val.startsWith('-')) {
          maxDepth = parseInt(val, 10);
          i += 1;
        }
      } else if (!arg.startsWith('-')) {
        root = path.resolve(ctx.cwd, arg);
      }
    }

    try {
      const catalog = await discoverRepositoryCatalog(root, maxDepth);
      ctx.stdout(json ? `${JSON.stringify(catalog, null, 2)}\n` : `${formatCatalog(catalog)}\n`);
      return { exitCode: 0 };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      ctx.stderr(`kit catalog: ${message}\n`);
      return { exitCode: 1 };
    }
  },
};
