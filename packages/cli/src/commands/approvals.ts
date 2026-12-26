// packages/cli/src/commands/approvals.ts
// Manage standing allow-always approval grants (ADR-0060): list | add | revoke.

import { loadUserGrants, revokeGrant, saveGrant } from '@agentic-sdlc-kit/core';
import { humanOnlyRefusal, resolveDeclaredActor } from '../application/human-only.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE =
  'Usage:\n' +
  '  kit approvals list [--json]\n' +
  '  kit approvals add <pattern> [--repo <path>] [--json]\n' +
  '  kit approvals revoke <id|pattern> [--json]\n';

function readFlagValue(argv: ReadonlyArray<string>, flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx < 0) return undefined;
  const val = argv[idx + 1];
  return val !== undefined && !val.startsWith('-') ? val : undefined;
}

function positionals(argv: ReadonlyArray<string>, valueFlags: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (valueFlags.has(arg)) {
      i += 1;
      continue;
    }
    if (!arg.startsWith('-')) out.push(arg);
  }
  return out;
}

async function runList(ctx: CommandContext, wantsJson: boolean): Promise<CommandResult> {
  const grants = await loadUserGrants();
  if (wantsJson) {
    ctx.stdout(JSON.stringify({ grants }, null, 2) + '\n');
    return { exitCode: 0 };
  }
  if (grants.length === 0) {
    ctx.stdout('No standing approval grants.\n');
    return { exitCode: 0 };
  }
  for (const g of grants) {
    ctx.stdout(`${g.id}  ${g.scope}  ${g.pattern}  ${g.repo}  (${g.grantedVia})\n`);
  }
  return { exitCode: 0 };
}

async function runAdd(
  ctx: CommandContext,
  pattern: string | undefined,
  wantsJson: boolean,
): Promise<CommandResult> {
  const actor = resolveDeclaredActor(ctx.argv);
  if (actor.kind === 'agent') {
    const message = humanOnlyRefusal('adding a standing approval grant', 'approvals add', actor.host ?? 'unknown');
    ctx.stderr(`kit: ${message}\n`);
    return { exitCode: 3, message };
  }
  if (!pattern) {
    ctx.stderr(`kit approvals add: missing <pattern>\n${USAGE}`);
    return { exitCode: 1, message: 'missing pattern' };
  }
  const repo = readFlagValue(ctx.argv, '--repo') ?? ctx.cwd;
  const res = await saveGrant({
    pattern,
    scope: 'always',
    repo,
    grantedVia: 'human-cli',
    host: 'human',
  });
  if (!res.ok) {
    ctx.stderr(`kit approvals add: ${res.error}\n`);
    return { exitCode: 1, message: res.error };
  }
  if (wantsJson) {
    ctx.stdout(JSON.stringify({ grant: res.grant }, null, 2) + '\n');
  } else {
    ctx.stdout(`Added grant ${res.grant.id}: ${res.grant.pattern} (${res.grant.repo})\n`);
  }
  return { exitCode: 0 };
}

async function runRevoke(
  ctx: CommandContext,
  target: string | undefined,
  wantsJson: boolean,
): Promise<CommandResult> {
  if (!target) {
    ctx.stderr(`kit approvals revoke: missing <id|pattern>\n${USAGE}`);
    return { exitCode: 1, message: 'missing target' };
  }
  const res = await revokeGrant(target);
  if (!res.ok) {
    ctx.stderr(`kit approvals revoke: ${res.error}\n`);
    return { exitCode: 1, message: res.error };
  }
  if (wantsJson) {
    ctx.stdout(JSON.stringify({ removed: res.removed }, null, 2) + '\n');
  } else {
    ctx.stdout(`Revoked ${res.removed} grant(s) matching '${target}'.\n`);
  }
  return { exitCode: 0 };
}

export const approvalsCommand: Command = {
  name: 'approvals',
  summary: 'Manage standing approval grants (list, add, revoke).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const wantsJson = ctx.argv.includes('--json');
    const [sub, arg] = positionals(ctx.argv, new Set(['--repo', '--host']));
    if (sub === 'list') return runList(ctx, wantsJson);
    if (sub === 'add') return runAdd(ctx, arg, wantsJson);
    if (sub === 'revoke') return runRevoke(ctx, arg, wantsJson);
    ctx.stderr(`kit approvals: unknown subcommand '${sub ?? ''}'\n${USAGE}`);
    return { exitCode: 1, message: 'unknown subcommand' };
  },
};
