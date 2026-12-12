// packages/cli/src/commands/ecosystem.ts
//
// `kit ecosystem status [--json]`: read-only report of how this kit is linked to the other tools.
// It changes nothing on disk and starts no process. `--json` prints the ecosystem-status/1 contract
// that hosts and the Claude Code mod consume.

import { promises as fs } from 'node:fs';
import { VERSION } from '../application/version.js';
import { loadUserRegistry } from '../application/external-mcp/user-registry.js';
import type { EcosystemProbes } from '../application/ecosystem/status.js';
import {
  buildEcosystemStatus,
  formatEcosystemStatus,
  pathProbe,
} from '../application/ecosystem/status.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = 'Usage: kit ecosystem status [--json]\n';

const registryProbe: EcosystemProbes['registry'] = async () => {
  const loaded = await loadUserRegistry();
  return loaded.ok
    ? { ok: true, servers: loaded.config.servers.map((s) => ({ id: s.id, enabled: s.enabled, command: s.command })) }
    : { ok: false, error: loaded.error };
};

export const ecosystemCommand: Command = {
  name: 'ecosystem',
  summary: 'Show how this kit is linked to memory, repository intelligence and the Claude mod.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const [sub, ...flags] = ctx.argv;
    if (sub !== 'status' || flags.some((f) => f !== '--json')) {
      ctx.stderr(USAGE);
      return { exitCode: 2, message: 'kit ecosystem: expected `status [--json]`' };
    }
    const status = await buildEcosystemStatus({
      kitVersion: VERSION,
      root: await realpathOr(ctx.cwd),
      probes: { onPath: pathProbe(process.env), registry: registryProbe },
    });
    ctx.stdout(flags.includes('--json') ? `${JSON.stringify(status, null, 2)}\n` : formatEcosystemStatus(status));
    return { exitCode: 0 };
  },
};

async function realpathOr(p: string): Promise<string> {
  return fs.realpath(p).catch(() => p);
}
