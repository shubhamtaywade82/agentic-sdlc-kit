// packages/cli/src/commands/improve.ts
//
// `kit improve scan` (continuous improvement, Phase 1): deterministic PII and secret findings.
// Reports only. It creates no issues and changes no files.
//
// Output never contains a matched value. Exit codes: 0 ok, 1 findings with --fail-on-findings,
// 2 usage or runtime error.
import path from 'node:path';
import { improvement } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit improve scan [options]

  --changed-only <ref>   Scan only files changed since <ref> (a base ref or SHA).
  --ignore-file <path>   Ignore globs, one per line (default: .pii-scan-ignore in the project root).
  --ignore <glob>        Extra ignore glob. Repeatable.
  --format json|md       Output format (default json). Output never contains matched values.
  --fail-on-findings     Exit 1 when any finding is reported.
`;

function single(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  const v = i >= 0 ? argv[i + 1] : undefined;
  return v !== undefined && !v.startsWith('--') ? v : undefined;
}

function repeated(argv: readonly string[], name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i + 1];
    if (argv[i] === name && v !== undefined && !v.startsWith('--')) out.push(v);
  }
  return out;
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit improve: ${message}\n`);
  return { exitCode, message };
}

async function scan(ctx: CommandContext, root: string): Promise<CommandResult> {
  const format = single(ctx.argv, '--format') ?? 'json';
  if (format !== 'json' && format !== 'md') return fail(ctx, `unknown --format ${format}`, 2);

  const changedOnly = single(ctx.argv, '--changed-only');
  const ignoreFile = single(ctx.argv, '--ignore-file');
  try {
    const report = await improvement.scanRepo({
      root,
      ...(changedOnly !== undefined ? { changedOnly } : {}),
      ...(ignoreFile !== undefined ? { ignoreFile: path.resolve(ctx.cwd, ignoreFile) } : {}),
      extraIgnores: repeated(ctx.argv, '--ignore'),
    });
    ctx.stdout(
      format === 'md' ? improvement.toMarkdown(report) : `${JSON.stringify(report, null, 2)}\n`,
    );
    const failOn = ctx.argv.includes('--fail-on-findings');
    return { exitCode: failOn && report.findings.length > 0 ? 1 : 0 };
  } catch (err) {
    // Report the error class and first line only. Never print file contents from here.
    const e = err as NodeJS.ErrnoException;
    const first = (e.message ?? '').split('\n')[0] ?? '';
    return fail(ctx, `scan failed: ${e.code ?? e.name}: ${first}`, 2);
  }
}

export const improveCommand: Command = {
  name: 'improve',
  summary: 'Continuous improvement: deterministic repository findings (kit improve scan)',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    const help = ctx.argv.includes('--help') || ctx.argv.includes('-h');
    if (help || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !help ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    if (sub === 'scan') return scan(ctx, root);
    return fail(ctx, `unknown subcommand: ${sub}`, 2);
  },
};
