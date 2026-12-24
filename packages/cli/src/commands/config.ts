// packages/cli/src/commands/config.ts
//
// `kit config init`: writes .agentic-mods/config.json from the checks `kit init`
// derives for the repository. Human-only (ADR-0040).

import path from 'node:path';
import { FileSystemRepositoryScanner } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { generateConfig } from '../application/bootstrap/config-generator.js';

const USAGE = 'Usage: kit config init [--mode warn|enforce] [--force] [--dry-run] [--dir <path>]\n';

/** The value after `flag`, undefined when the flag is absent, or null when it has no value. */
function valueOf(argv: readonly string[], flag: string): string | undefined | null {
  const i = argv.indexOf(flag);
  if (i === -1) return undefined;
  const value = argv[i + 1];
  return value === undefined || value.startsWith('-') ? null : value;
}

function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit config: ${message}\n${USAGE}`);
  return { exitCode: 1, message };
}

export const configCommand: Command = {
  name: 'config',
  summary: 'Write the agentic-mods gate configuration.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    if (ctx.argv[0] !== 'init') return fail(ctx, 'unknown config subcommand');
    const dir = valueOf(ctx.argv, '--dir');
    const mode = valueOf(ctx.argv, '--mode') ?? 'warn';
    if (dir === null) return fail(ctx, '--dir needs a value');
    if (mode !== 'warn' && mode !== 'enforce') return fail(ctx, '--mode must be warn or enforce');
    const scan = await new FileSystemRepositoryScanner().scan(path.resolve(ctx.cwd, dir ?? '.'));
    if (!scan.ok) return fail(ctx, `discovery failed: ${scan.error.message}`);
    const options = {
      mode,
      force: ctx.argv.includes('--force'),
      dryRun: ctx.argv.includes('--dry-run'),
    } as const;
    ctx.stdout(JSON.stringify(await generateConfig(scan.value, options), null, 2) + '\n');
    return { exitCode: 0 };
  },
};
