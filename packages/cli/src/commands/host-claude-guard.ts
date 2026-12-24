// packages/cli/src/commands/host-claude-guard.ts
//
// Activates the kit's Claude Code plugins through the Claude Code CLI.
// A link in `.claude/plugins/` is not activation: headless and interactive sessions load a plugin
// only after `claude plugin marketplace add` and `claude plugin install`.

import { spawnSync } from 'node:child_process';
import type { HostScope } from '@agentic-sdlc-kit/core';

const MARKETPLACE = 'agentic-sdlc-kit';

/** The plugins `kit host install claude-code` activates (docs/HOST_INTEGRATIONS.md, section 6). */
export const KIT_CLAUDE_PLUGINS = [
  'sdlc-guard',
  'secret-guard',
  'model-router',
  'run-observer',
  'stop-gate',
  'session-brief',
] as const;
const TIMEOUT_MS = 120_000;

export interface GuardRunResult {
  code: number | null | 'ENOENT';
  stdout: string;
  stderr: string;
}

export type GuardRun = (argv: string[], cwd: string) => GuardRunResult;

/** `plugins` lists the kit plugins that are installed; active only when all of them are. */
export type ClaudeGuardActivation =
  { active: true; plugins: string[] } | { active: false; reason: string; plugins: string[] };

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

function failureReason(result: GuardRunResult, parsed: CliJson | null, label: string): string {
  const message = typeof parsed?.message === 'string' ? parsed.message.trim() : '';
  if (message) return message;
  const stderr = result.stderr.trim();
  if (stderr) return stderr.split('\n').slice(-1)[0] ?? stderr;
  const outcome = typeof parsed?.outcome === 'string' ? ` (outcome: ${parsed.outcome})` : '';
  return `claude plugin ${label} failed with exit code ${String(result.code)}${outcome}`;
}

type StepResult = { ok: true } | { ok: false; reason: string; missingCli: boolean };

/** One `claude plugin …` command; it succeeded only when it exited 0 and printed outcome "ok". */
function cliStep(run: GuardRun, argv: string[], cwd: string, label: string): StepResult {
  const result = runStep(run, argv, cwd);
  if (result.code === 'ENOENT') {
    return { ok: false, reason: 'claude CLI not found on PATH', missingCli: true };
  }
  const parsed = parseLastLine(result.stdout);
  if (result.code === 0 && parsed?.outcome === 'ok') return { ok: true };
  return { ok: false, reason: failureReason(result, parsed, label), missingCli: false };
}

/**
 * Adds the kit marketplace, then installs each kit plugin. A failed plugin does not stop the
 * others: they are independent, and the result names what is active and what failed.
 */
export function activateClaudeGuard(options: ActivateClaudeGuardOptions): ClaudeGuardActivation {
  if (!options.marketplaceDir) {
    return {
      active: false,
      reason: 'this kit install carries no Claude Code marketplace',
      plugins: [],
    };
  }
  const run = options.run ?? defaultRun;
  const { scope, cwd } = options;
  const scoped = ['--scope', scope, '--json'];
  const added = cliStep(
    run,
    ['plugin', 'marketplace', 'add', options.marketplaceDir, ...scoped],
    cwd,
    'marketplace add',
  );
  if (!added.ok) return { active: false, reason: added.reason, plugins: [] };
  const plugins: string[] = [];
  const failures: string[] = [];
  for (const name of KIT_CLAUDE_PLUGINS) {
    const step = cliStep(
      run,
      ['plugin', 'install', `${name}@${MARKETPLACE}`, ...scoped],
      cwd,
      'install',
    );
    if (step.ok) plugins.push(name);
    else if (step.missingCli) return { active: false, reason: step.reason, plugins };
    else failures.push(`${name}: ${step.reason}`);
  }
  return failures.length === 0
    ? { active: true, plugins }
    : { active: false, reason: failures.join('; '), plugins };
}
