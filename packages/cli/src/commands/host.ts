// packages/cli/src/commands/host.ts
//
// `kit host list | install <host|all> [--scope user|project] [--dir <p>]
//                 [--home <p>] [--force] [--dry-run] [--json]`
//
// Installs the standing agent procedure into each AI host's instruction
// surface once, so per ticket the user types a single line and the host
// drives the kit's evidence-gated loop (`kit next --json`) on its own.

import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SCOPE,
  HOST_IDS,
  isHostId,
  planHostTargets,
  type HostId,
  type HostScope,
  type McpServerEntry,
} from '@agentic-sdlc-kit/core';
import { activateClaudeGuard, KIT_CLAUDE_PLUGINS } from './host-claude-guard.js';
import { applyTarget, type ApplyResult } from './host-apply.js';
import { resolveKitMcp, type KitMcpResolution } from './host-mcp.js';
import { resolveKitMarketplaceDir } from './plugin-linker.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = [
  'Usage: kit host list',
  '       kit host install <host|all> [--scope user|project] [--dir <project>] [--home <dir>]',
  '                        [--force] [--dry-run] [--json] [--maintainer] [--no-guard]',
  '',
  `Hosts: ${HOST_IDS.join(', ')}`,
  'Default scope: user where the host has a global surface, otherwise project.',
  'Existing files you edited are never overwritten without --force; shared files',
  '(AGENTS.md, GEMINI.md, CONVENTIONS.md) only get a replaceable managed block.',
  '--no-guard skips activating the Claude Code sdlc-guard plugin (claude plugin install).',
].join('\n');

function opt(argv: ReadonlyArray<string>, name: string): string | undefined {
  const i = argv.indexOf(name);
  const v = i === -1 ? undefined : argv[i + 1];
  return v && !v.startsWith('-') ? v : undefined;
}

function listText(): string {
  const lines = ['kit host: instruction surfaces', ''];
  for (const host of HOST_IDS) {
    const scope = DEFAULT_SCOPE[host];
    const paths = planHostTargets(host, scope)!.map((t) => t.path);
    lines.push(`  ${host.padEnd(12)} [${scope}]  ${paths.join(', ')}`);
  }
  return lines.join('\n');
}

interface Plan {
  readonly host: HostId;
  readonly scope: HostScope;
  readonly root: string;
}

function resolvePlans(ctx: CommandContext, which: string): Plan[] | string {
  const explicit = opt(ctx.argv, '--scope');
  if (explicit !== undefined && explicit !== 'user' && explicit !== 'project') {
    return `--scope must be 'user' or 'project' (got '${explicit}')`;
  }
  if (which !== 'all' && !isHostId(which)) return `unknown host '${which}'`;
  const hosts: HostId[] = which === 'all' ? [...HOST_IDS] : [which as HostId];
  const home = path.resolve(opt(ctx.argv, '--home') ?? os.homedir());
  const project = path.resolve(ctx.cwd, opt(ctx.argv, '--dir') ?? '.');
  const plans: Plan[] = [];
  for (const host of hosts) {
    const scope = (explicit as HostScope | undefined) ?? DEFAULT_SCOPE[host];
    if (!planHostTargets(host, scope)) {
      if (which === 'all') continue; // an explicit scope that some hosts lack is not an error for 'all'
      return `${host} has no ${scope}-scope instruction surface`;
    }
    plans.push({ host, scope, root: scope === 'user' ? home : project });
  }
  return plans;
}

type AppliedResult = ApplyResult & { host: HostId; scope: HostScope };

async function applyPlans(
  plans: readonly Plan[],
  opts: { force: boolean; dryRun: boolean },
  maintainer: boolean,
  kit: KitMcpResolution,
  opencodeGuard: string | undefined,
): Promise<AppliedResult[]> {
  const results: AppliedResult[] = [];
  for (const p of plans) {
    const targets = planHostTargets(p.host, p.scope, {
      maintainer,
      kitMcp: kit.entry ?? undefined,
      opencodeGuard,
    })!;
    for (const t of targets) {
      results.push({ host: p.host, scope: p.scope, ...(await applyTarget(p.root, t, opts)) });
    }
  }
  return results;
}

async function runInstall(ctx: CommandContext, which: string): Promise<CommandResult> {
  const plans = resolvePlans(ctx, which);
  if (typeof plans === 'string') {
    ctx.stderr(`kit host: ${plans}`);
    return { exitCode: 1 };
  }
  const opts = { force: ctx.argv.includes('--force'), dryRun: ctx.argv.includes('--dry-run') };
  const maintainer = ctx.argv.includes('--maintainer');
  const kit = resolveKitMcp(process.env);
  const mcpPaths = plannedMcpPaths(plans, maintainer);
  if (mcpPaths.length > 0) warnKitMcp(ctx, kit, mcpPaths);
  const opencodeGuard =
    resolveOpenCodeGuard(path.dirname(fileURLToPath(import.meta.url))) ?? undefined;
  if (plans.some((p) => p.host === 'opencode') && opencodeGuard === undefined) {
    ctx.stderr(
      'kit host: this kit install carries no OpenCode guard (plugins/sdlc-guard/opencode/guard.ts), so OpenCode tool calls are not policy-checked; rebuild or reinstall the kit',
    );
  }
  const results = await applyPlans(plans, opts, maintainer, kit, opencodeGuard);
  const guard = guardOutcome(ctx, plans, opts.dryRun);
  if (guard.warning) ctx.stderr(guard.warning);
  ctx.stdout(formatResults(results, opts.dryRun, ctx.argv.includes('--json'), guard));
  return { exitCode: results.some((r) => r.action === 'refused') ? 1 : 0 };
}

/**
 * The kit's OpenCode guard module, shipped by the build next to the compiled commands directory
 * (dist/plugins/sdlc-guard/opencode/guard.ts). Only the CLI's own install location is trusted: no flag or
 * environment variable can point OpenCode at a different module. Null when the install carries no guard.
 */
export function resolveOpenCodeGuard(commandsDir: string): string | null {
  const guard = path.resolve(commandsDir, '..', 'plugins', 'sdlc-guard', 'opencode', 'guard.ts');
  return existsSync(guard) ? guard : null;
}

const DUMMY_MCP: McpServerEntry = { command: 'kit', args: ['mcp'], env: {} };

/** MCP config paths planned across the selected host targets. */
function plannedMcpPaths(plans: readonly Plan[], maintainer: boolean): string[] {
  return plans.flatMap((p) =>
    (planHostTargets(p.host, p.scope, { maintainer, kitMcp: DUMMY_MCP }) ?? [])
      .filter((t) => t.mode === 'mcp-server')
      .map((t) => t.path),
  );
}

/** The MCP entry is still written when runtime commands are missing, so the user is told what to fix. */
function warnKitMcp(ctx: CommandContext, kit: KitMcpResolution, paths: readonly string[]): void {
  if (kit.entry === null) {
    const list = [...new Set(paths)].join(', ');
    ctx.stderr(
      `kit host: 'kit' is not on PATH, so the MCP config (${list}) is not written; install the kit and re-run`,
    );
  }
  if (kit.missing.length > 0) {
    ctx.stderr(
      `kit host: not on PATH: ${kit.missing.join(', ')}; the kit's MCP server needs them (kit rails doctor reports them)`,
    );
  }
}

interface ClaudeGuardState {
  active: boolean;
  scope: HostScope;
  plugins: string[];
  reason?: string;
}

interface GuardOutcome {
  readonly json?: ClaudeGuardState;
  readonly line?: string;
  readonly warning?: string;
}

function activeGuardOutcome(scope: HostScope, plugins: string[]): GuardOutcome {
  return {
    json: { active: true, scope, plugins },
    line: `  active    claude-code  kit plugins ${plugins.join(', ')} (claude plugin install, scope ${scope})`,
  };
}

function inactiveGuardOutcome(scope: HostScope, reason: string, plugins: string[]): GuardOutcome {
  // Only a missing sdlc-guard leaves tool calls unchecked; the other plugins add context and gates.
  const effect = plugins.includes('sdlc-guard')
    ? `active: ${plugins.join(', ')}`
    : 'tool calls are not policy-checked';
  return {
    json: { active: false, scope, plugins, reason },
    line: `  inactive  claude-code  kit plugins — ${reason}; ${effect}`,
    warning: `kit host: claude-code kit plugins are not all active: ${reason}; ${effect}`,
  };
}

function guardOutcome(ctx: CommandContext, plans: readonly Plan[], dryRun: boolean): GuardOutcome {
  const plan = plans.find((p) => p.host === 'claude-code');
  if (!plan || ctx.argv.includes('--no-guard')) return {};
  if (dryRun) {
    return { line: `  would activate claude-code kit plugins ${KIT_CLAUDE_PLUGINS.join(', ')}` };
  }
  const projectRoot = path.resolve(ctx.cwd, opt(ctx.argv, '--dir') ?? '.');
  const result = activateClaudeGuard({
    scope: plan.scope,
    cwd: projectRoot,
    marketplaceDir: resolveKitMarketplaceDir(),
  });
  return result.active
    ? activeGuardOutcome(plan.scope, result.plugins)
    : inactiveGuardOutcome(plan.scope, result.reason, result.plugins);
}

function formatResults(
  rs: ReadonlyArray<ApplyResult & { host: HostId }>,
  dry: boolean,
  json: boolean,
  guard: GuardOutcome = {},
): string {
  if (json) {
    const body = guard.json
      ? { dryRun: dry, results: rs, claudeGuard: guard.json }
      : { dryRun: dry, results: rs };
    return JSON.stringify(body, null, 2);
  }
  const lines = rs.map(
    (r) =>
      `  ${r.action.padEnd(9)} ${r.host.padEnd(12)} ${r.path}${r.reason ? `  (${r.reason})` : ''}`,
  );
  if (guard.line) lines.push(guard.line);
  return [dry ? 'kit host install (dry run, nothing written)' : 'kit host install', ...lines].join(
    '\n',
  );
}

export const hostCommand: Command = {
  name: 'host',
  summary: `Install the standing agent procedure into AI hosts (${HOST_IDS.join(', ')}).`,
  async run(ctx: CommandContext): Promise<CommandResult> {
    const positional = ctx.argv.filter((a, i) => !a.startsWith('-') && !isOptValue(ctx.argv, i));
    const [sub, which] = positional;
    if (ctx.argv.includes('--help') || !sub) {
      ctx.stdout(USAGE);
      return { exitCode: sub || ctx.argv.includes('--help') ? 0 : 1 };
    }
    if (sub === 'list') {
      ctx.stdout(listText());
      return { exitCode: 0 };
    }
    if (sub === 'install' && which) return runInstall(ctx, which);
    ctx.stderr(`kit host: unknown or incomplete subcommand\n${USAGE}`);
    return { exitCode: 1 };
  },
};

/** True when argv[i] is the value of a value-taking flag (so it is not a positional). */
function isOptValue(argv: ReadonlyArray<string>, i: number): boolean {
  const prev = argv[i - 1];
  return prev === '--scope' || prev === '--dir' || prev === '--home';
}
