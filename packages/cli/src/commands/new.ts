// packages/cli/src/commands/new.ts
//
// `kit new <name> [--stack <stack>] [--dir <path>] [--json]`.
// Scaffolds a new greenfield application repository (M8).

import path from 'node:path';
import { scaffoldGreenfieldApp, type GreenfieldAppResult } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

export const newCommand: Command = {
  name: 'new',
  summary:
    'Scaffold a new application with baseline architecture ADR, profile, and initial spec (M8).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const name = ctx.argv.find((a) => !a.startsWith('-'));
    if (!name) {
      ctx.stderr('kit new: error: missing required application name\n');
      return { exitCode: 1, message: 'Missing application name' };
    }

    const isJson = ctx.argv.includes('--json');
    const stack = flagValue(ctx.argv, '--stack');
    const profile = flagValue(ctx.argv, '--profile');
    const kind = flagValue(ctx.argv, '--kind');
    const dir = flagValue(ctx.argv, '--dir');
    const targetDir = dir ? path.resolve(ctx.cwd, dir) : ctx.cwd;

    const res = await scaffoldGreenfieldApp({ name, targetDir, stack, profile, kind });
    if (!res.ok) {
      ctx.stderr(`kit new: error: ${res.error.message}\n`);
      return { exitCode: 1, message: res.error.message };
    }

    if (isJson) {
      ctx.stdout(JSON.stringify(res.value, null, 2) + '\n');
    } else {
      ctx.stdout(formatSummary(res.value));
    }
    return { exitCode: 0 };
  },
};

function flagValue(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1) return undefined;
  const val = argv[idx + 1];
  return val && !val.startsWith('-') ? val : undefined;
}

function formatSummary(result: GreenfieldAppResult): string {
  const lines: string[] = [
    `Application:   ${result.name}`,
    `Location:      ${result.appDir}`,
    `Profile:       ${result.profilePath}`,
    `Baseline ADR:  ${result.adrPath}`,
    `Initial Spec:  ${result.specPath}`,
    '',
    `Successfully created greenfield application '${result.name}'.`,
  ];
  return lines.join('\n') + '\n';
}

function formatHelp(): string {
  return [
    'Usage: kit new <name> [--profile <id>] [--kind <kind>] [--stack <stack>] [--dir <path>] [--json]',
    '',
    'Scaffold a new greenfield application repository with baseline architecture ADRs,',
    'project profile (.ai-kit/project.yml), and initial feature specification.',
    '',
    'Options:',
    '  --profile <id>    Curated profile id (e.g. node-typescript-sdk, ruby-gem, rails-app, nextjs-workbench)',
    '  --kind <kind>     Project kind (library, ruby-gem, application, service, workbench, trading-bot, agent-runtime, monorepo)',
    '  --stack <stack>   Target stack (default: derived from profile or node-typescript)',
    '  --dir <path>      Destination directory (default: current working directory)',
    '  --json            Output machine-readable creation result',
    '  --help            Show this message',
    '',
  ].join('\n');
}
