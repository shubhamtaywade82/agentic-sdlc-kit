// packages/cli/src/commands/bootstrap.ts
//
// `kit bootstrap`: detect the host and the stack, apply an agentic-mods preset
// in Claude Code, write the gate configuration, install the host integration
// and run `kit doctor`. Human-only (ADR-0040): it installs plugins and writes
// configuration that changes how every later agent session behaves.

import path from 'node:path';

import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner, isHostId } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { detectHost } from '../application/bootstrap/host-detection.js';
import {
  ModProfileError,
  applyModProfile,
  availablePresets,
  presetForStacks,
  presetsDir,
  type ModProfileResult,
} from '../application/bootstrap/mod-profile.js';
import {
  ConfigWriteError,
  assertNoConfigLink,
  generateConfig,
  type GateMode,
} from '../application/bootstrap/config-generator.js';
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
  /** The presets folder, the preset to apply and what it would change; absent when mods are skipped. */
  readonly mods?: {
    readonly dir: string;
    readonly preset: string;
    readonly change: ModProfileResult;
  };
}

const VALUE_FLAGS: readonly string[] = ['--profile', '--dir', '--mode'];
const SWITCH_FLAGS: readonly string[] = ['--dry-run', '--no-mods', '--no-config'];

interface Tokens {
  readonly values: ReadonlyMap<string, string>;
  readonly switches: ReadonlySet<string>;
  readonly positionals: readonly string[];
}

/** Sorts each token into a value flag with its value, a switch or a positional; a flag without its value is the error to print. */
function sortTokens(argv: readonly string[]): Tokens | string {
  const values = new Map<string, string>();
  const switches = new Set<string>();
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (SWITCH_FLAGS.includes(token)) {
      switches.add(token);
      continue;
    }
    if (VALUE_FLAGS.includes(token)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('-')) return `${token} needs a value`;
      values.set(token, value);
      continue;
    }
    if (token.startsWith('-')) return `unknown argument: ${token}`;
    positionals.push(token);
  }
  return { values, switches, positionals };
}

/** The parsed options, or the usage error to print: an unknown or malformed argument refuses the run before it starts. */
function parseArgs(argv: readonly string[]): BootstrapArgs | string {
  const tokens = sortTokens(argv);
  if (typeof tokens === 'string') return tokens;
  const { values, switches, positionals } = tokens;
  if (positionals.length > 1) return `unexpected argument: ${positionals[1]}`;
  const mode = values.get('--mode') ?? 'warn';
  if (mode !== 'warn' && mode !== 'enforce') return `--mode must be warn or enforce, not '${mode}'`;
  return {
    host: positionals[0],
    profile: values.get('--profile'),
    dir: values.get('--dir'),
    mode,
    dryRun: switches.has('--dry-run'),
    noMods: switches.has('--no-mods'),
    noConfig: switches.has('--no-config'),
  };
}

/** Works out what bootstrap will do without changing anything; a string is the error to print. */
async function plan(ctx: CommandContext, args: BootstrapArgs): Promise<BootstrapPlan | string> {
  const root = path.resolve(ctx.cwd, args.dir ?? '.');
  const host = args.host ?? detectHost(process.env, root);
  if (host === 'unknown')
    return 'could not detect the host; pass it as an argument: kit bootstrap <host>';
  // Checked before any mod is installed: an unknown host would otherwise fail only after the other steps ran.
  if (!isHostId(host)) return `unknown host '${host}'`;
  if (!args.noConfig) assertNoConfigLink(root);
  const scan = await new FileSystemRepositoryScanner().scan(root);
  if (!scan.ok) return `discovery failed: ${scan.error.message}`;
  if (args.noMods || host !== 'claude-code') return { root, host, scan: scan.value };
  const dir = presetsDir();
  const preset = args.profile ?? presetForStacks(scan.value.detectedStacks, availablePresets(dir));
  // An unknown preset fails here, so a dry run reports it too.
  const change = applyModProfile(dir, preset, { dryRun: true });
  return { root, host, scan: scan.value, mods: { dir, preset, change } };
}

function summary(planned: BootstrapPlan, args: BootstrapArgs): string {
  let mods = planned.mods?.preset ?? 'skipped (agentic-mods run only in Claude Code)';
  if (args.noMods) mods = 'skipped (--no-mods)';
  return [
    `Host:     ${planned.host}`,
    `Install:  kit host install ${planned.host}, at user scope (outside the repository)`,
    `Mods:     ${mods}`,
    `Repo:     ${planned.root}`,
    `Mode:     ${args.mode}`,
    '',
  ].join('\n');
}

function listed(ids: readonly string[]): string {
  return ids.length > 0 ? ids.join(', ') : 'nothing';
}

/** The mods a real run would install and enable, by id. */
function changePreview(change: ModProfileResult): string {
  return [
    `        would install: ${listed(change.installed)}`,
    `        would enable:  ${listed(change.enabled)}`,
    '',
  ].join('\n');
}

function applyMods(ctx: CommandContext, mods: NonNullable<BootstrapPlan['mods']>): void {
  const result = applyModProfile(mods.dir, mods.preset, { dryRun: false });
  ctx.stdout(
    `Mods: installed ${result.installed.length}, enabled ${result.enabled.length}, already on ${result.unchanged.length}\n`,
  );
}

async function apply(
  ctx: CommandContext,
  planned: BootstrapPlan,
  args: BootstrapArgs,
): Promise<CommandResult> {
  if (planned.mods) applyMods(ctx, planned.mods);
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

/** One error line on stderr; the result carries no message, so the entry point does not print it a second time. */
function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit bootstrap: ${message}\n`);
  return { exitCode };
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
      if (planned.mods) ctx.stdout(changePreview(planned.mods.change));
      ctx.stdout('\nDry run: no changes made.\n');
      return { exitCode: 0 };
    } catch (error) {
      if (error instanceof ModProfileError || error instanceof ConfigWriteError) {
        return fail(ctx, error.message);
      }
      throw error;
    }
  },
};

const HELP = [
  'Usage: kit bootstrap [<host>] [--profile <preset>] [--mode warn|enforce] [--dry-run] [--no-mods] [--no-config] [--dir <path>]',
  '',
  'Bootstrap a repository for the Agentic SDLC Kit: apply an agentic-mods preset (Claude Code only),',
  'write .agentic-mods/config.json, run `kit host install <host>`, then `kit doctor`.',
  '`kit host install` installs at user scope: for Claude Code that is under ~/.claude, outside --dir.',
  '',
  'Options:',
  '  <host>             The AI host to set up (default: detected from the environment)',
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
