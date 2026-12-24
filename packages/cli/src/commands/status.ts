// packages/cli/src/commands/status.ts
//
// `kit status [--json]`: a concise read-only view of repository and
// ecosystem health. It starts no process and changes nothing on disk.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ecosystemSnapshot } from '../application/ecosystem/snapshot.js';
import { formatEcosystemStatus } from '../application/ecosystem/status.js';
import type { Command, CommandContext, CommandResult } from './types.js';

interface ConfigSummary {
  readonly gateMode?: string;
  readonly contractMode?: string;
  readonly architectureMode?: string;
  readonly firewallMode?: string;
}

async function readConfigSummary(root: string): Promise<ConfigSummary | null> {
  try {
    const raw = await fs.readFile(path.join(root, '.agentic-mods', 'config.json'), 'utf8');
    const config = JSON.parse(raw) as {
      evidence?: { gateMode?: string };
      contract?: { mode?: string };
      architecture?: { mode?: string };
      firewall?: { mode?: string };
    };
    return {
      gateMode: config.evidence?.gateMode,
      contractMode: config.contract?.mode,
      architectureMode: config.architecture?.mode,
      firewallMode: config.firewall?.mode,
    };
  } catch {
    return null;
  }
}

/** A mode read from the repository: plain names as they are, anything else JSON-quoted so it cannot reach the terminal raw. */
function shown(mode: unknown): string {
  if (mode === undefined) return 'unset';
  return typeof mode === 'string' && /^[a-z-]+$/.test(mode) ? mode : JSON.stringify(mode);
}

export const statusCommand: Command = {
  name: 'status',
  summary: 'Show repository, ecosystem, and gate status.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout('Usage: kit status [--json]\n');
      return { exitCode: 0 };
    }

    const isJson = ctx.argv.includes('--json');
    const status = await ecosystemSnapshot(ctx.cwd);
    const config = await readConfigSummary(ctx.cwd);

    if (isJson) {
      ctx.stdout(
        JSON.stringify({ repository: ctx.cwd, ecosystem: status, config }, null, 2) + '\n',
      );
      return { exitCode: 0 };
    }

    const lines = [`Repository: ${ctx.cwd}`];
    if (config) {
      lines.push(
        `Gates:     evidence=${shown(config.gateMode)} contract=${shown(config.contractMode)} architecture=${shown(config.architectureMode)} firewall=${shown(config.firewallMode)}`,
      );
    } else {
      lines.push('Gates:     no .agentic-mods/config.json');
    }
    lines.push('', formatEcosystemStatus(status).trimEnd());
    ctx.stdout(lines.join('\n') + '\n');
    return { exitCode: 0 };
  },
};
