// packages/cli/src/commands/security.ts
//
// `kit security check [--json]`: read-only security posture of a repository:
// the agentic-mods config and its firewall mode, the project profile, and
// secrets in the MCP server configs. It changes nothing; exit 1 when a check fails.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { improvement } from '@agentic-sdlc-kit/core';
import { escapeControls } from '../output/index.js';
import type { Command, CommandContext, CommandResult } from './types.js';

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

const USAGE = 'Usage: kit security check [--json]\n';
const MCP_CONFIGS = ['.mcp.json', '.ai-kit/mcp-servers.json'];

async function readText(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

async function configChecks(root: string): Promise<Check[]> {
  const text = await readText(path.join(root, '.agentic-mods', 'config.json'));
  if (text === null)
    return [{ name: 'config', ok: false, detail: 'missing .agentic-mods/config.json' }];
  let config: { firewall?: { mode?: unknown } } | null;
  try {
    config = JSON.parse(text) as typeof config;
  } catch {
    return [{ name: 'config', ok: false, detail: '.agentic-mods/config.json is not valid JSON' }];
  }
  const mode = config?.firewall?.mode;
  return [
    { name: 'config', ok: true, detail: 'config present' },
    // JSON-quoted and escaped: the value comes from the repository, and JSON.stringify leaves C1 and DEL raw.
    {
      name: 'firewall',
      ok: mode === 'warn' || mode === 'enforce',
      detail: `firewall mode: ${mode === undefined ? 'unset' : escapeControls(JSON.stringify(mode))}`,
    },
  ];
}

async function profileCheck(root: string): Promise<Check> {
  const present = (await readText(path.join(root, '.ai-kit', 'project.yml'))) !== null;
  return {
    name: 'profile',
    ok: present,
    detail: present ? 'project profile present' : 'missing .ai-kit/project.yml',
  };
}

/** Runs the Kit's own secret detector over the MCP configs, which often carry tokens by mistake. */
async function secretsCheck(root: string): Promise<Check> {
  const leaking: string[] = [];
  for (const file of MCP_CONFIGS) {
    const text = await readText(path.join(root, file));
    if (text !== null && improvement.scanText(text, file).some((f) => f.rule.startsWith('secret-')))
      leaking.push(file);
  }
  return {
    name: 'secrets',
    ok: leaking.length === 0,
    detail:
      leaking.length === 0
        ? 'no secrets found in MCP configs'
        : `possible secret in ${leaking.join(', ')}`,
  };
}

export const securityCommand: Command = {
  name: 'security',
  summary: 'Check repository security posture.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    if (ctx.argv[0] !== 'check') {
      ctx.stderr(USAGE);
      return { exitCode: 1, message: 'unknown security subcommand' };
    }
    const checks = [
      ...(await configChecks(ctx.cwd)),
      await profileCheck(ctx.cwd),
      await secretsCheck(ctx.cwd),
    ];
    const ok = checks.every((check) => check.ok);
    if (ctx.argv.includes('--json')) ctx.stdout(JSON.stringify({ ok, checks }, null, 2) + '\n');
    else
      for (const check of checks)
        ctx.stdout(`${check.ok ? '[ok]' : '[FAIL]'} ${check.name}: ${check.detail}\n`);
    return { exitCode: ok ? 0 : 1 };
  },
};
