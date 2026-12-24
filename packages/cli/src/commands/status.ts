// packages/cli/src/commands/status.ts
//
// `kit status [--json]`: a concise read-only view of repository and
// ecosystem health. It starts no process and changes nothing on disk.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ecosystemSnapshot } from '../application/ecosystem/snapshot.js';
import { formatEcosystemStatus } from '../application/ecosystem/status.js';
import { escapeControls } from '../output/index.js';
import type { Command, CommandContext, CommandResult } from './types.js';

interface ConfigSummary {
  readonly gateMode?: string;
  readonly contractMode?: string;
  readonly architectureMode?: string;
  readonly firewallMode?: string;
}

/** The gate config as the repository has it: absent, present but unusable (with a fixed reason), or read. */
type ConfigRead =
  | { readonly state: 'missing' }
  | { readonly state: 'unreadable'; readonly reason: string }
  | ({ readonly state: 'parsed' } & ConfigSummary);

/** Parses the config's text. The parser's own message quotes a piece of the file, so the reason is fixed text instead. */
function parseConfig(raw: string): ConfigRead {
  let config: unknown;
  try {
    config = JSON.parse(raw);
  } catch {
    return { state: 'unreadable', reason: 'is not valid JSON' };
  }
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    return { state: 'unreadable', reason: 'is not a JSON object' };
  }
  const parsed = config as {
    evidence?: { gateMode?: string };
    contract?: { mode?: string };
    architecture?: { mode?: string };
    firewall?: { mode?: string };
  };
  return {
    state: 'parsed',
    gateMode: parsed.evidence?.gateMode,
    contractMode: parsed.contract?.mode,
    architectureMode: parsed.architecture?.mode,
    firewallMode: parsed.firewall?.mode,
  };
}

async function readConfig(root: string): Promise<ConfigRead> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(root, '.agentic-mods', 'config.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { state: 'missing' };
    return { state: 'unreadable', reason: 'cannot be read' };
  }
  return parseConfig(raw);
}

/** A mode read from the repository: plain names as they are, anything else JSON-quoted and escaped so it cannot reach the terminal raw. */
function shown(mode: unknown): string {
  if (mode === undefined) return 'unset';
  return typeof mode === 'string' && /^[a-z-]+$/.test(mode)
    ? mode
    : escapeControls(JSON.stringify(mode));
}

function gatesLine(config: ConfigRead): string {
  if (config.state === 'missing') return 'Gates:     no .agentic-mods/config.json';
  if (config.state === 'unreadable') return `Gates:     .agentic-mods/config.json ${config.reason}`;
  return `Gates:     evidence=${shown(config.gateMode)} contract=${shown(config.contractMode)} architecture=${shown(config.architectureMode)} firewall=${shown(config.firewallMode)}`;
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
    const config = await readConfig(ctx.cwd);

    if (isJson) {
      ctx.stdout(
        JSON.stringify({ repository: ctx.cwd, ecosystem: status, config }, null, 2) + '\n',
      );
      return { exitCode: 0 };
    }

    const lines = [`Repository: ${ctx.cwd}`, gatesLine(config)];
    lines.push('', formatEcosystemStatus(status).trimEnd());
    ctx.stdout(lines.join('\n') + '\n');
    return { exitCode: 0 };
  },
};
