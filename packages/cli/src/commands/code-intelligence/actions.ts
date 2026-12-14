// packages/cli/src/commands/code-intelligence/actions.ts
//
// `kit codeintel list` and `kit codeintel setup`.

import path from 'node:path';
import { loadEffectiveServerConfig } from '../../application/external-mcp/index.js';
import { describeDiagnostics, livePacks, type PackLoad } from '../../application/first-party-packs.js';
import type { CommandContext, CommandResult } from '../types.js';
import { contributingPacks, selectContribution } from './contributions.js';
import { ensureProfile, selectProvider } from './project-file.js';
import { PROFILE_PATH, fail } from './shared.js';

/** `kit codeintel list`: every contribution, with which are detected here. */
export async function list(ctx: CommandContext, load: PackLoad): Promise<CommandResult> {
  const liveIds = new Set(livePacks(load).map((p) => p.manifest.id));
  const contributors = contributingPacks(load);
  if (contributors.length === 0) {
    ctx.stdout('no shipped pack contributes a code-intelligence provider\n');
    return { exitCode: 0 };
  }
  for (const { pack, contribution } of contributors) {
    const detected = liveIds.has(pack.manifest.id) ? 'detected here' : 'not detected here';
    ctx.stdout(
      `${pack.manifest.id}: provider ${contribution.provider}, server ${contribution.serverId} — ${detected}\n`,
    );
  }
  if (load.diagnostics.length > 0) {
    ctx.stderr(`${describeDiagnostics(load.diagnostics)}\n`);
    return { exitCode: 1 };
  }
  return { exitCode: 0 };
}

export async function setup(ctx: CommandContext, load: PackLoad): Promise<CommandResult> {
  if (load.diagnostics.length > 0) return fail(ctx, describeDiagnostics(load.diagnostics));
  const chosen = await selectContribution(ctx, load);
  if ('message' in chosen) return fail(ctx, chosen.message);
  const root = path.resolve(ctx.cwd);
  const effective = await loadEffectiveServerConfig(root);
  if (!effective.ok) return fail(ctx, `kit codeintel setup: ${effective.error}`);
  if (!effective.config.servers.some((s) => s.id === chosen.contribution.serverId && s.enabled)) {
    return fail(
      ctx,
      `kit codeintel setup: '${chosen.contribution.serverId}' is not installed. Run: kit mcp install ${chosen.contribution.serverId}`,
    );
  }
  const profile = await ensureProfile(ctx, root);
  if (profile !== undefined) return fail(ctx, profile);
  return selectProvider(ctx, path.join(root, PROFILE_PATH), chosen.contribution);
}
