// packages/cli/src/commands/host-claude-guard.ts
//
// Activates the kit's Claude Code guard plugin through the Claude Code CLI.
// A link in `.claude/plugins/` is not activation: headless and interactive sessions load a plugin
// only after `claude plugin marketplace add` and `claude plugin install`.

import { spawnSync } from 'node:child_process';
import type { HostScope } from '@agentic-sdlc-kit/core';

const PLUGIN_ID = 'sdlc-guard@agentic-sdlc-kit';
const TIMEOUT_MS = 120_000;

export interface GuardRunResult {
  code: number | null | 'ENOENT';
  stdout: string;
  stderr: string;
}

export type GuardRun = (argv: string[], cwd: string) => GuardRunResult;

export type ClaudeGuardActivation =
  | { active: true; detail: string }
  | { active: false; reason: string };

export interface ActivateClaudeGuardOptions {
  scope: HostScope;
  cwd: string;
  marketplaceDir: string | null;
  run?: GuardRun;
}

/** Default runner: spawns `claude` from PATH with a timeout; a missing binary is reported as ENOENT. */
function defaultRun(argv: string[], cwd: string): GuardRunResult {
  const r = spawnSync('claude', argv, { cwd, encoding: 'utf8', timeout: TIMEOUT_MS });
  if (r.error) {
    const code = (r.error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { code: 'ENOENT', stdout: '', stderr: r.error.message };
    return { code: null, stdout: r.stdout ?? '', stderr: `${r.stderr ?? ''}${r.error.message}` };
  }
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function runStep(run: GuardRun, argv: string[], cwd: string): GuardRunResult {
  try {
    return run(argv, cwd);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'ENOENT' : null;
    return {
      code,
      stdout: '',
      stderr: err instanceof Error ? err.message : String(err),
    };
  }
}

interface CliJson {
  outcome?: unknown;
  message?: unknown;
}

function parseLastLine(stdout: string): CliJson | null {
  const line = stdout
    .trim()
    .split('\n')
    .filter((text) => text.trim() !== '')
    .pop();
  if (!line) return null;
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as CliJson)
      : null;
  } catch {
    return null;
  }
}

function failureReason(result: GuardRunResult, parsed: CliJson | null, step: number): string {
  const message = typeof parsed?.message === 'string' ? parsed.message.trim() : '';
  if (message) return message;
  const stderr = result.stderr.trim();
  if (stderr) return stderr.split('\n').slice(-1)[0] ?? stderr;
  const label = step === 0 ? 'marketplace add' : 'install';
  const outcome = typeof parsed?.outcome === 'string' ? ` (outcome: ${parsed.outcome})` : '';
  return `claude plugin ${label} failed with exit code ${String(result.code)}${outcome}`;
}

/** Runs the two Claude Code marketplace commands; active only when both exit 0 with outcome "ok". */
export function activateClaudeGuard(options: ActivateClaudeGuardOptions): ClaudeGuardActivation {
  if (!options.marketplaceDir) {
    return { active: false, reason: 'this kit install carries no Claude Code marketplace' };
  }
  const run = options.run ?? defaultRun;
  const { scope, cwd, marketplaceDir } = options;
  const steps = [
    ['plugin', 'marketplace', 'add', marketplaceDir, '--scope', scope, '--json'],
    ['plugin', 'install', PLUGIN_ID, '--scope', scope, '--json'],
  ];
  let detail = `${PLUGIN_ID} active (scope ${scope})`;
  for (const [index, argv] of steps.entries()) {
    const result = runStep(run, argv, cwd);
    if (result.code === 'ENOENT') return { active: false, reason: 'claude CLI not found on PATH' };
    const parsed = parseLastLine(result.stdout);
    if (result.code !== 0 || parsed?.outcome !== 'ok') {
      return { active: false, reason: failureReason(result, parsed, index) };
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) detail = parsed.message.trim();
  }
  return { active: true, detail };
}
