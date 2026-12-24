// packages/cli/src/commands/config.ts
//
// `kit config init`: writes .agentic-mods/config.json from the checks `kit init`
// derives for the repository. Human-only (ADR-0040).

import path from 'node:path';
import { FileSystemRepositoryScanner } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import {
  ConfigWriteError,
  generateConfig,
  type GateMode,
} from '../application/bootstrap/config-generator.js';

const USAGE = 'Usage: kit config init [--mode warn|enforce] [--force] [--dry-run] [--dir <path>]';
const VALUE_FLAGS: readonly string[] = ['--mode', '--dir'];
const SWITCH_FLAGS: readonly string[] = ['--force', '--dry-run'];

interface InitArgs {
  readonly mode: GateMode;
  readonly dir: string | undefined;
  readonly force: boolean;
  readonly dryRun: boolean;
}

/** The options after `init`, or the usage error: an unknown or malformed argument is refused before anything is written. */
function parseInitArgs(argv: readonly string[]): InitArgs | string {
  const values = new Map<string, string>();
  const switches = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (SWITCH_FLAGS.includes(token)) {
      switches.add(token);
      continue;
    }
    if (!VALUE_FLAGS.includes(token)) {
      return token.startsWith('-') ? `unknown argument: ${token}` : `unexpected argument: ${token}`;
    }
    const value = argv[++i];
    if (value === undefined || value.startsWith('-')) return `${token} needs a value`;
    values.set(token, value);
  }
  const mode = values.get('--mode') ?? 'warn';
  if (mode !== 'warn' && mode !== 'enforce') return '--mode must be warn or enforce';
  return {
    mode,
    dir: values.get('--dir'),
    force: switches.has('--force'),
    dryRun: switches.has('--dry-run'),
  };
}

function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit config: ${message}\n`);
  return { exitCode: 1 };
}

async function writeConfig(ctx: CommandContext, args: InitArgs): Promise<CommandResult> {
  const scan = await new FileSystemRepositoryScanner().scan(path.resolve(ctx.cwd, args.dir ?? '.'));
  if (!scan.ok) return fail(ctx, `discovery failed: ${scan.error.message}`);
  ctx.stdout(JSON.stringify(await generateConfig(scan.value, args), null, 2) + '\n');
  return { exitCode: 0 };
}

export const configCommand: Command = {
  name: 'config',
  summary: 'Write the agentic-mods gate configuration.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(`${USAGE}\n`);
      return { exitCode: 0 };
    }
    if (ctx.argv[0] !== 'init') return fail(ctx, `unknown config subcommand\n${USAGE}`);
    const args = parseInitArgs(ctx.argv.slice(1));
    if (typeof args === 'string') return fail(ctx, `${args}\n${USAGE}`);
    try {
      return await writeConfig(ctx, args);
    } catch (error) {
      if (error instanceof ConfigWriteError) return fail(ctx, error.message);
      throw error;
    }
  },
};
