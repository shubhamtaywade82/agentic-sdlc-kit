// packages/cli/src/commands/code-intelligence/doctor.ts
//
// `kit codeintel doctor`: each link of the chain is a named check — the pack
// detects here, the project selects the provider, the server is registered,
// its grants are complete, its executable is on PATH, and the provider
// answers a real health call through the broker.

import { constants as fsConstants, promises as fs } from 'node:fs';
import path from 'node:path';
import type { LoadedPack } from '@agentic-sdlc-kit/core';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import { loadEffectiveServerConfig } from '../../application/external-mcp/index.js';
import { loadPacks, type PackLoad } from '../../application/first-party-packs.js';
import type { CommandContext, CommandResult } from '../types.js';
import { selectContribution } from './contributions.js';
import { expectedTools, grantCheck, healthCheck } from './health.js';
import { PROFILE_PATH, fail, type Check, type Contribution, type ContributingPack } from './shared.js';

type EffectiveServerConfig = Awaited<ReturnType<typeof loadEffectiveServerConfig>>;

async function onPath(command: string): Promise<string | undefined> {
  const candidates = path.isAbsolute(command)
    ? [command]
    : (process.env.PATH ?? '').split(path.delimiter).map((dir) => path.join(dir, command));
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      await fs.access(candidate, fsConstants.X_OK);
      return candidate;
    } catch {
      // Not in this directory; keep looking.
    }
  }
  return undefined;
}

/** The pack itself: its detection evidence holds here. Re-running the evidence is what makes this a check instead of an assumption the selection already proved once. */
async function packCheck(root: string, pack: LoadedPack): Promise<Check> {
  const live = (await loadPacks(root)).resolved.detected.some(
    (d: { packId: string }) => d.packId === pack.manifest.id,
  );
  return {
    name: 'pack',
    ok: live,
    detail: live ? `${pack.manifest.id} detects this repository` : `pack '${pack.manifest.id}' does not detect this repository`,
  };
}

async function projectCheck(root: string, contribution: Contribution): Promise<Check> {
  const profile = await fs
    .readFile(path.join(root, PROFILE_PATH), 'utf8')
    .then(parseProfileFromYaml, () => undefined);
  const selected = Boolean(
    profile?.ok && profile.value.codeIntelligence?.provider === contribution.provider,
  );
  return {
    name: 'project',
    ok: selected,
    detail: selected ? `codeIntelligence selects ${contribution.provider}` : "run 'kit codeintel setup'",
  };
}

function registryCheck(
  contribution: Contribution,
  effective: EffectiveServerConfig,
  registered: boolean,
): Check {
  return {
    name: 'registry',
    ok: registered,
    detail: registered
      ? `${contribution.serverId} (${effective.ok ? effective.origins[contribution.serverId] : ''})`
      : `run 'kit mcp install ${contribution.serverId}'`,
  };
}

async function executableCheck(command: string | undefined, serverId: string): Promise<Check> {
  const executable = command === undefined ? undefined : await onPath(command);
  return {
    name: 'executable',
    ok: executable !== undefined,
    detail: executable ?? `${command ?? serverId} is not on PATH; see the install guide`,
  };
}

/** Registry, grants, executable and — only when all three hold — the real health call. */
async function serverChecks(root: string, chosen: ContributingPack): Promise<Check[]> {
  const { contribution } = chosen;
  const effective = await loadEffectiveServerConfig(root);
  const server = effective.ok
    ? effective.config.servers.find((s) => s.id === contribution.serverId)
    : undefined;
  const registered = server !== undefined && server.enabled;
  const checks: Check[] = [registryCheck(contribution, effective, registered)];
  if (server !== undefined && registered) {
    const granted = server.tools.map((t) => t.name);
    checks.push(grantCheck(contribution.serverId, granted, expectedTools(contribution.serverId)));
  }
  const executable = await executableCheck(server?.command, contribution.serverId);
  checks.push(executable);
  if (registered && executable.ok) {
    const health = await healthCheck(root, chosen);
    if (health !== undefined) checks.push(health);
  }
  return checks;
}

async function doctorChecks(root: string, chosen: ContributingPack): Promise<Check[]> {
  return [
    await packCheck(root, chosen.pack),
    await projectCheck(root, chosen.contribution),
    ...(await serverChecks(root, chosen)),
  ];
}

export async function doctor(ctx: CommandContext, load: PackLoad): Promise<CommandResult> {
  const chosen = await selectContribution(ctx, load);
  if ('message' in chosen) return fail(ctx, chosen.message);
  const checks = await doctorChecks(path.resolve(ctx.cwd), chosen);
  for (const c of checks) ctx.stdout(`[${c.ok ? 'ok' : 'FAIL'}] ${c.name}: ${c.detail}\n`);
  return { exitCode: checks.every((c) => c.ok) ? 0 : 1 };
}
