// packages/cli/src/commands/bootstrap.ts
//
// `kit bootstrap`: detect host/repo, select a profile, install the host,
// and prepare a repository for the Agentic SDLC Kit.

import path from 'node:path';

import { FileSystemRepositoryScanner } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { detectHost, type HostId } from '../application/bootstrap/host-detection.js';
import { applyModProfile } from '../application/bootstrap/mod-profile.js';
import { generateConfig } from '../application/bootstrap/config-generator.js';
import { detectRepoProfile } from '../application/bootstrap/repo-detection.js';
import { selectProfile } from '../application/bootstrap/profile-selection.js';
import { hostCommand } from './host.js';
import { doctorCommand } from './doctor.js';

interface ParsedBootstrapArgs {
  host?: string;
  profile?: string;
  mode: 'warn' | 'enforce';
  dryRun: boolean;
  noMods: boolean;
  noConfig: boolean;
  json: boolean;
}

function parseArgs(argv: readonly string[]): ParsedBootstrapArgs {
  const args: ParsedBootstrapArgs = { mode: 'warn', dryRun: false, noMods: false, noConfig: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--host' && argv[i + 1]) args.host = argv[++i];
    else if (arg === '--profile' && argv[i + 1]) args.profile = argv[++i];
    else if (arg === '--mode' && argv[i + 1]) {
      const mode = argv[++i];
      if (mode === 'warn' || mode === 'enforce') args.mode = mode;
    } else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--no-mods') args.noMods = true;
    else if (arg === '--no-config') args.noConfig = true;
    else if (arg === '--json') args.json = true;
  }
  return args;
}

function opt(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  const v = i === -1 ? undefined : argv[i + 1];
  return v && !v.startsWith('-') ? v : undefined;
}

export const bootstrapCommand: Command = {
  name: 'bootstrap',
  summary: 'Bootstrap a repository for the Agentic SDLC Kit.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const args = parseArgs(ctx.argv);
    const targetRoot = path.resolve(ctx.cwd, opt(ctx.argv, '--dir') ?? '.');
    const host = args.host ?? detectHost(process.env, targetRoot);

    if (host === 'unknown' && args.host === undefined) {
      ctx.stderr('kit bootstrap: could not detect host; pass --host <host>\n');
      return { exitCode: 1, message: 'host not detected' };
    }

    const scanner = new FileSystemRepositoryScanner();
    const scan = await scanner.scan(targetRoot);
    if (!scan.ok) {
      ctx.stderr(`kit bootstrap: discovery failed: ${scan.error.message}\n`);
      return { exitCode: 1, message: scan.error.message };
    }

    const repoProfile = detectRepoProfile(targetRoot);
    const profile = selectProfile(host as HostId, repoProfile, args.profile);

    const lines: string[] = [
      `Host:     ${host}`,
      `Profile:  ${profile}`,
      `Repo:     ${targetRoot}`,
      `Mode:     ${args.mode}`,
    ];

    if (args.dryRun) {
      lines.push('', 'Dry run: no changes made.');
      ctx.stdout(lines.join('\n') + '\n');
      return { exitCode: 0 };
    }

    if (!args.noMods && host === 'claude-code') {
      const modResult = await applyModProfile(profile, { dryRun: args.dryRun, host });
      ctx.stdout(`Mods: enabled ${modResult.enabled.length}, disabled ${modResult.disabled.length}, skipped ${modResult.skipped.length}\n`);
    }

    if (!args.noConfig) {
      const configResult = await generateConfig(targetRoot, { mode: args.mode, force: false, dryRun: args.dryRun });
      ctx.stdout(`Config: ${configResult.written ? 'written' : 'unchanged'} (${configResult.path})\n`);
    }

    // Host install.
    const hostResult = await hostCommand.run({
      ...ctx,
      argv: ['install', host, ...(args.dryRun ? ['--dry-run'] : [])],
      stdout: ctx.stdout,
    });
    if (hostResult.exitCode !== 0) {
      ctx.stderr('kit bootstrap: host install failed\n');
      return hostResult;
    }

    // Doctor.
    const doctorResult = await doctorCommand.run({ ...ctx, argv: [], stdout: ctx.stdout });
    if (doctorResult.exitCode !== 0) {
      ctx.stderr('kit bootstrap: doctor reported issues\n');
    }

    lines.push('', 'Bootstrap complete.');
    lines.push('Next: run `kit inspect`, then review `.ai-kit/project.yml`.');
    ctx.stdout(lines.join('\n') + '\n');
    return { exitCode: 0 };
  },
};

function formatHelp(): string {
  return [
    'Usage: kit bootstrap [--host <host>] [--profile <profile>] [--mode warn|enforce] [--dry-run] [--json] [--no-mods] [--no-config] [--dir <path>]',
    '',
    'Bootstrap a repository for the Agentic SDLC Kit.',
    '',
    'Options:',
    '  --host <host>      Override host detection',
    '  --profile <id>     Override profile selection',
    '  --mode <mode>      Gate mode: warn or enforce (default: warn)',
    '  --dry-run          Show planned actions without changing anything',
    '  --json             Reserved for machine-readable output',
    '  --no-mods          Skip mod profile installation',
    '  --no-config        Skip config generation',
    '  --dir <path>       Target repository (default: current directory)',
    '  -h, --help         Show this help',
    '',
  ].join('\n');
}