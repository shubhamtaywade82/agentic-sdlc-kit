// packages/cli/src/commands/bootstrap.ts
//
// `kit bootstrap`: detect the host and the stack, apply an agentic-mods preset
// in Claude Code, write the gate configuration, install the host integration
// and run `kit doctor`. Human-only (ADR-0040): it installs plugins and writes
// configuration that changes how every later agent session behaves.

import path from 'node:path';

import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { detectHost } from '../application/bootstrap/host-detection.js';
import {
  ModProfileError,
  applyModProfile,
  availablePresets,
  loadPreset,
  presetForStacks,
  presetsDir,
} from '../application/bootstrap/mod-profile.js';
import { generateConfig, type GateMode } from '../application/bootstrap/config-generator.js';
import { hostCommand } from './host.js';
import { doctorCommand } from './doctor.js';

interface BootstrapArgs {
  readonly host?: string;
  readonly profile?: string;
  readonly dir?: string;
  readonly mode: GateMode;
  readonly dryRun: boolean;
  readonly noMods: boolean;
  readonly noConfig: boolean;
}

interface BootstrapPlan {
  readonly root: string;
  readonly host: string;
  readonly scan: RepositoryScan;
  /** The presets folder and the preset to apply; absent when mods are skipped. */
  readonly mods?: { readonly dir: string; readonly preset: string };
}

const VALUE_FLAGS = ['--host', '--profile', '--dir', '--mode'] as const;

/** The parsed options, or the usage error to print. */
function parseArgs(argv: readonly string[]): BootstrapArgs | string {
  const values: Partial<Record<(typeof VALUE_FLAGS)[number], string>> = {};
  for (const flag of VALUE_FLAGS) {
    const i = argv.indexOf(flag);
    if (i === -1) continue;
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('-')) return `${flag} needs a value`;
    values[flag] = value;
  }
  const mode = values['--mode'] ?? 'warn';
  if (mode !== 'warn' && mode !== 'enforce') return `--mode must be warn or enforce, not '${mode}'`;
  return {
    host: values['--host'],
    profile: values['--profile'],
    dir: values['--dir'],
    mode,
    dryRun: argv.includes('--dry-run'),
    noMods: argv.includes('--no-mods'),
    noConfig: argv.includes('--no-config'),
  };
}

/** Works out what bootstrap will do without changing anything; a string is the error to print. */
async function plan(ctx: CommandContext, args: BootstrapArgs): Promise<BootstrapPlan | string> {
  const root = path.resolve(ctx.cwd, args.dir ?? '.');
  const host = args.host ?? detectHost(process.env, root);
  if (host === 'unknown') return 'could not detect the host; pass --host <host>';
  const scan = await new FileSystemRepositoryScanner().scan(root);
  if (!scan.ok) return `discovery failed: ${scan.error.message}`;
  if (args.noMods || host !== 'claude-code') return { root, host, scan: scan.value };
  const dir = presetsDir();
  const preset = args.profile ?? presetForStacks(scan.value.detectedStacks, availablePresets(dir));
  loadPreset(dir, preset); // An unknown preset fails here, so a dry run reports it too.
  return { root, host, scan: scan.value, mods: { dir, preset } };
}

function summary(planned: BootstrapPlan, args: BootstrapArgs): string {
  let mods = planned.mods?.preset ?? 'skipped (agentic-mods run only in Claude Code)';
  if (args.noMods) mods = 'skipped (--no-mods)';
  return [
    `Host:     ${planned.host}`,
    `Mods:     ${mods}`,
    `Repo:     ${planned.root}`,
    `Mode:     ${args.mode}`,
    '',
  ].join('\n');
}

async function apply(
  ctx: CommandContext,
  planned: BootstrapPlan,
  args: BootstrapArgs,
): Promise<CommandResult> {
  if (planned.mods) {
    const mods = applyModProfile(planned.mods.dir, planned.mods.preset, { dryRun: false });
    ctx.stdout(
      `Mods: installed ${mods.installed.length}, enabled ${mods.enabled.length}, already on ${mods.unchanged.length}\n`,
    );
  }
  if (!args.noConfig) {
    const config = await generateConfig(planned.scan, { mode: args.mode, force: false });
    ctx.stdout(
      `Config: ${config.written ? 'written' : 'kept the existing file'} (${config.path})\n`,
    );
  }
  const install = await hostCommand.run({
    ...ctx,
    cwd: planned.root,
    argv: ['install', planned.host],
  });
  if (install.exitCode !== 0) return fail(ctx, 'host install failed', install.exitCode);
  const doctor = await doctorCommand.run({ ...ctx, cwd: planned.root, argv: [] });
  if (doctor.exitCode !== 0)
    return fail(ctx, 'setup finished, but kit doctor reported issues (see above)', doctor.exitCode);
  ctx.stdout(
    '\nBootstrap complete.\nNext: run `kit inspect`, then review `.ai-kit/project.yml`.\n',
  );
  return { exitCode: 0 };
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit bootstrap: ${message}\n`);
  return { exitCode, message };
}

export const bootstrapCommand: Command = {
  name: 'bootstrap',
  summary: 'Bootstrap a repository for the Agentic SDLC Kit.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(HELP);
      return { exitCode: 0 };
    }
    const args = parseArgs(ctx.argv);
    if (typeof args === 'string') return fail(ctx, args);
    try {
      const planned = await plan(ctx, args);
      if (typeof planned === 'string') return fail(ctx, planned);
      ctx.stdout(summary(planned, args));
      if (!args.dryRun) return await apply(ctx, planned, args);
      ctx.stdout('\nDry run: no changes made.\n');
      return { exitCode: 0 };
    } catch (error) {
      if (error instanceof ModProfileError) return fail(ctx, error.message);
      throw error;
    }
  },
};

const HELP = [
  'Usage: kit bootstrap [--host <host>] [--profile <preset>] [--mode warn|enforce] [--dry-run] [--no-mods] [--no-config] [--dir <path>]',
  '',
  'Bootstrap a repository for the Agentic SDLC Kit: apply an agentic-mods preset (Claude Code only),',
  'write .agentic-mods/config.json, run `kit host install <host>`, then `kit doctor`.',
  '',
  'Options:',
  '  --host <host>      Override host detection',
  '  --profile <preset> Override the preset chosen from the detected stack; presets come from the',
  '                     installed agentic-mods marketplace',
  '  --mode <mode>      Gate mode: warn or enforce (default: warn)',
  '  --dry-run          Show the plan without changing anything',
  '  --no-mods          Skip the agentic-mods preset',
  '  --no-config        Skip .agentic-mods/config.json',
  '  --dir <path>       Target repository (default: current directory)',
  '  -h, --help         Show this help',
  '',
].join('\n');
