// packages/cli/src/commands/dashboard.ts
//
// `kit dashboard snapshot [--json]` — the read-only document the
// sdlc-dashboard plugin renders. This command only assembles: workflow
// facts come from core (collectRunSnapshots), git facts come from the
// repository. It never writes state and never guesses a value.

import { execFileSync } from 'node:child_process';
import { DASHBOARD_SNAPSHOT_SCHEMA_VERSION, type DashboardSnapshot, type RepositorySnapshot } from '@agentic-sdlc-kit/contracts';
import { collectRunSnapshots } from '@agentic-sdlc-kit/core';
import { resolveRepo } from './attach-git.js';
import type { Command, CommandContext, CommandResult } from './types.js';

function gitOutput(cwd: string, args: readonly string[]): string | null {
  try {
    return execFileSync('git', [...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

/** Git facts for the dashboard header. A non-repository is `unavailable`, not an error. */
export function readRepository(cwd: string): RepositorySnapshot {
  const repo = resolveRepo(cwd);
  if (repo === null) {
    return {
      status: 'unavailable',
      root: null,
      branch: null,
      headSha: null,
      reason: 'not inside a git work tree',
    };
  }
  const branch = gitOutput(repo.root, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const headSha = gitOutput(repo.root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  const missing: string[] = [];
  if (branch === null) missing.push('branch (detached or unknown)');
  if (headSha === null) missing.push('HEAD (no commits)');
  return {
    status: missing.length === 0 ? 'ok' : 'partial',
    root: repo.root,
    branch,
    headSha,
    ...(missing.length > 0 ? { reason: `not resolved: ${missing.join(', ')}` } : {}),
  };
}

export async function buildDashboardSnapshot(cwd: string, now: Date): Promise<DashboardSnapshot> {
  const runs = await collectRunSnapshots(cwd);
  return {
    schemaVersion: DASHBOARD_SNAPSHOT_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    repository: readRepository(cwd),
    runs: {
      status: runs.status,
      ...(runs.reason !== undefined ? { reason: runs.reason } : {}),
      items: [...runs.items],
    },
  };
}

function formatHuman(snapshot: DashboardSnapshot): string {
  const repo = snapshot.repository;
  const lines = [
    `repository: ${repo.root ?? 'unavailable'} (${repo.branch ?? 'no branch'} @ ${repo.headSha ?? 'no HEAD'})`,
  ];
  if (snapshot.runs.status !== 'ok') lines.push(`runs: ${snapshot.runs.status} — ${snapshot.runs.reason ?? ''}`);
  if (snapshot.runs.items.length === 0) lines.push('runs: none');
  for (const run of snapshot.runs.items) {
    const counts = run.tasks.counts;
    const progress = counts === null ? 'tasks unknown' : `${counts.completed}/${counts.total ?? '?'} done`;
    lines.push(`${run.featureId} (${run.status}): ${run.requiredAction} — ${progress}`);
    lines.push(`  next: ${run.nextInvocation}`);
  }
  return lines.join('\n') + '\n';
}

function formatHelp(): string {
  return [
    'kit dashboard snapshot [--json]',
    '  Read-only snapshot of repository and feature-run state for the sdlc-dashboard plugin.',
    '  --json  print the versioned DashboardSnapshot document',
    '',
  ].join('\n');
}

export const dashboardCommand: Command = {
  name: 'dashboard',
  summary: 'Read-only dashboard snapshot of repository and feature-run state.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || ctx.argv.length === 0) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }
    const [sub, ...rest] = ctx.argv;
    if (sub !== 'snapshot') {
      ctx.stderr(`kit dashboard: unknown subcommand '${sub ?? ''}' (expected 'snapshot')\n`);
      return { exitCode: 1, message: 'unknown subcommand' };
    }
    const snapshot = await buildDashboardSnapshot(ctx.cwd, new Date());
    ctx.stdout(rest.includes('--json') ? JSON.stringify(snapshot, null, 2) + '\n' : formatHuman(snapshot));
    return { exitCode: 0 };
  },
};
