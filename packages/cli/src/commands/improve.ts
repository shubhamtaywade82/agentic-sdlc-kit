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
import type { GitHubApi, GitHubApiOptions } from '../application/improvement/github-api.js';
import { kitIssues, kitScan } from './improve-kit.js';
import { defaultGitHub, projectIssues, type ProjectIssueDeps } from './improve-project.js';
import { requestReview } from './improve-review.js';

const HELP = `Usage:
  kit improve scan   [--target project|kit] [options]
  kit improve issues --target project [--sync] [--repo owner/name] [options]
  kit improve issues --target kit [--key <key>] [--submit [--yes]]
  kit improve review --pr <n> [--kind <kind>] [--instruction <text>] [--repo owner/name] [--yes]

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

issues --target project:
  (no flags)             Dry run: draft one issue per rule and file. No token, no GitHub call.
  --sync                 Create or update those issues in this repository (GITHUB_TOKEN, GH_TOKEN
                         or your gh login). Closed issues are never reopened; fixed findings are
                         reported as stale, never closed. Bodies never contain matched values.
  --repo owner/name      Target repository (default: GITHUB_REPOSITORY, then the origin remote).
  --format json|md       Output format (default json). --ignore-file and --ignore work as for scan.
  Exit 1 when the privacy gate withholds an issue.

review:
  Asks this repository's ai-review.yml workflow (ci-agent) for one focused AI review. The kit has
  no review engine of its own. The workflow's review gate still applies: an open, non-draft PR
  from this repository, every other check green, and this kind not yet reviewed at the head.
  --kind <kind>          correctness (default), security, testing, architecture, performance,
                         maintainability, documentation, or custom.
  --instruction <text>   The focus for a custom review only (up to 500 characters).
  --yes                  Send it. Without --yes, nothing is sent: AI reviews cost money.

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

function runProjectIssues(
  ctx: CommandContext,
  root: string,
  deps: ProjectIssueDeps,
): Promise<CommandResult> | CommandResult {
  const format = single(ctx.argv, '--format') ?? 'json';
  if (format !== 'json' && format !== 'md') return fail(ctx, `unknown --format ${format}`, 2);
  const repo = single(ctx.argv, '--repo');
  const ignoreFile = single(ctx.argv, '--ignore-file');
  return projectIssues(
    ctx,
    root,
    {
      sync: ctx.argv.includes('--sync'),
      format,
      ...(repo !== undefined ? { repo } : {}),
      ...(ignoreFile !== undefined ? { ignoreFile: path.resolve(ctx.cwd, ignoreFile) } : {}),
      extraIgnores: repeated(ctx.argv, '--ignore'),
    },
    deps,
  );
}

async function runIssues(
  ctx: CommandContext,
  root: string,
  deps: ProjectIssueDeps,
): Promise<CommandResult> {
  const target = targetOf(ctx);
  if (target === undefined || target === 'invalid')
    return fail(ctx, 'issues needs --target kit or --target project', 2);
  if (target === 'project') return runProjectIssues(ctx, root, deps);
  const key = single(ctx.argv, '--key');
  const opts = {
    ...(key !== undefined ? { key } : {}),
    submit: ctx.argv.includes('--submit'),
    yes: ctx.argv.includes('--yes'),
  };
  return kitIssues(ctx, root, opts, deps.gh);
}

function runReview(ctx: CommandContext, deps: ProjectIssueDeps): Promise<CommandResult> {
  const pick = (name: string): Record<string, string> => {
    const v = single(ctx.argv, `--${name}`);
    return v === undefined ? {} : { [name]: v };
  };
  return requestReview(
    ctx,
    {
      ...pick('pr'),
      ...pick('kind'),
      ...pick('instruction'),
      ...pick('repo'),
      yes: ctx.argv.includes('--yes'),
    },
    deps,
  );
}

export interface ImproveDeps {
  readonly gh?: GhRunner;
  readonly env?: NodeJS.ProcessEnv;
  readonly github?: (opts: GitHubApiOptions) => GitHubApi;
}

/** `gh`, the environment and the GitHub client are injectable so tests never reach GitHub. */
export function createImproveCommand(deps: ImproveDeps = {}): Command {
  const resolved: ProjectIssueDeps = {
    gh: deps.gh ?? defaultGh,
    env: deps.env ?? process.env,
    github: deps.github ?? defaultGitHub,
  };
  return {
    name: 'improve',
    summary:
      'Continuous improvement: project findings, and opt-in sanitized feedback about the kit (ADR-0028)',
    async run(ctx: CommandContext): Promise<CommandResult> {
      const sub = ctx.argv.find((a) => !a.startsWith('-'));
      const help = ctx.argv.includes('--help') || ctx.argv.includes('-h');
      if (help || sub === undefined) {
        ctx.stdout(HELP);
        return { exitCode: sub === undefined && !help ? 2 : 0 };
      }
      const root = path.resolve(ctx.cwd);
      if (sub === 'scan') return runScan(ctx, root);
      if (sub === 'issues') return runIssues(ctx, root, resolved);
      if (sub === 'review') return runReview(ctx, resolved);
      return fail(ctx, `unknown subcommand: ${sub}`, 2);
    },
  };
}

export const improveCommand: Command = createImproveCommand();
