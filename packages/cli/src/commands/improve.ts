// packages/cli/src/commands/improve.ts
//
// `kit improve` (ADR-0028). Two targets: `project` findings stay in the user's repository;
// `kit` feedback is sanitized, opt-in, and sent upstream only by the user.
//
// Output never contains a matched value. Exit codes: 0 ok, 1 findings with --fail-on-findings,
// 2 usage or runtime error.
import path from 'node:path';
import { improvement } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { defaultGh, type GhRunner } from '../application/improvement/upstream.js';
import { kitIssues, kitScan } from './improve-kit.js';

const HELP = `Usage:
  kit improve scan   [--target project|kit] [options]
  kit improve issues --target kit [--key <key>] [--submit [--yes]]

Targets (ADR-0028):
  project  Findings about this repository. They stay here and are never sent upstream.
  kit      Sanitized feedback about the kit itself. Capture is opt-in (.ai-kit/improvement.yml);
           only you can send it, one report at a time, after previewing it.

scan --target project:
  --changed-only <ref>   Scan only files changed since <ref> (a base ref or SHA).
  --ignore-file <path>   Ignore globs, one per line (default: .ai-kit/scan-ignore).
  --ignore <glob>        Extra ignore glob. Repeatable.
  --format json|md       Output format (default json). Output never contains matched values.
  --fail-on-findings     Exit 1 when any finding is reported.

issues --target kit:
  (no flags)             Preview every local report as the issue it would become.
  --key <key>            Limit to one report.
  --submit --key <key>   Show exactly what would be sent, and where.
  --submit --yes         Send it with your own gh login, or get a prefilled link if gh is unavailable.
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

type Target = 'project' | 'kit';

function targetOf(ctx: CommandContext, fallback?: Target): Target | 'invalid' | undefined {
  const t = single(ctx.argv, '--target') ?? fallback;
  if (t === undefined) return undefined;
  return t === 'project' || t === 'kit' ? t : 'invalid';
}

async function runScan(ctx: CommandContext, root: string): Promise<CommandResult> {
  const target = targetOf(ctx, 'project');
  if (target === 'invalid') return fail(ctx, 'unknown --target (use project or kit)', 2);
  if (target === 'project') return scan(ctx, root);
  const format = single(ctx.argv, '--format') ?? 'json';
  if (format !== 'json' && format !== 'md') return fail(ctx, `unknown --format ${format}`, 2);
  return kitScan(ctx, root, format);
}

async function runIssues(ctx: CommandContext, root: string, gh: GhRunner): Promise<CommandResult> {
  const target = targetOf(ctx);
  if (target === undefined || target === 'invalid') return fail(ctx, 'issues needs --target kit or --target project', 2);
  if (target === 'project') return fail(ctx, 'issues --target project is not built yet (ADR-0028 P2)', 2);
  const key = single(ctx.argv, '--key');
  const opts = { ...(key !== undefined ? { key } : {}), submit: ctx.argv.includes('--submit'), yes: ctx.argv.includes('--yes') };
  return kitIssues(ctx, root, opts, gh);
}

/** `gh` is injectable so tests never reach GitHub. */
export function createImproveCommand(deps: { readonly gh?: GhRunner } = {}): Command {
  const gh = deps.gh ?? defaultGh;
  return {
    name: 'improve',
    summary: 'Continuous improvement: project findings, and opt-in sanitized feedback about the kit (ADR-0028)',
    async run(ctx: CommandContext): Promise<CommandResult> {
      const sub = ctx.argv.find((a) => !a.startsWith('-'));
      const help = ctx.argv.includes('--help') || ctx.argv.includes('-h');
      if (help || sub === undefined) {
        ctx.stdout(HELP);
        return { exitCode: sub === undefined && !help ? 2 : 0 };
      }
      const root = path.resolve(ctx.cwd);
      if (sub === 'scan') return runScan(ctx, root);
      if (sub === 'issues') return runIssues(ctx, root, gh);
      return fail(ctx, `unknown subcommand: ${sub}`, 2);
    },
  };
}

export const improveCommand: Command = createImproveCommand();
