// packages/cli/src/commands/security.ts
//
// `kit security check [--json]`: read-only security posture check for a repository.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command, CommandContext, CommandResult } from './types.js';

const SECRET_PATTERNS = [
  /ghp_[A-Za-z0-9]{20,}/,
  /gho_[A-Za-z0-9]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /xox[baprs]-[A-Za-z0-9-]{20,}/,
];

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

export const securityCommand: Command = {
  name: 'security',
  summary: 'Check repository security posture.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv[0];
    if (sub !== 'check') {
      ctx.stderr('Usage: kit security check [--json]\n');
      return { exitCode: 1, message: 'unknown security subcommand' };
    }
    const isJson = ctx.argv.includes('--json');
    const checks: { name: string; ok: boolean; detail: string }[] = [];

    const config = await readJson(path.join(ctx.cwd, '.agentic-mods', 'config.json')) as {
      firewall?: { mode?: string };
      evidence?: { gateMode?: string };
    } | null;
    checks.push({
      name: 'config',
      ok: config !== null,
      detail: config ? 'config present' : 'missing .agentic-mods/config.json',
    });
    if (config) {
      checks.push({
        name: 'firewall',
        ok: config.firewall?.mode === 'warn' || config.firewall?.mode === 'enforce',
        detail: `firewall mode: ${config.firewall?.mode ?? 'unset'}`,
      });
    }

    const profilePath = path.join(ctx.cwd, '.ai-kit', 'project.yml');
    checks.push({
      name: 'profile',
      ok: await fs.access(profilePath).then(() => true, () => false),
      detail: (await fs.access(profilePath).then(() => true, () => false)) ? 'project profile present' : 'missing .ai-kit/project.yml',
    });

    let secretFound = false;
    for (const file of ['.mcp.json', '.ai-kit/mcp-servers.json']) {
      try {
        const text = await fs.readFile(path.join(ctx.cwd, file), 'utf8');
        if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) secretFound = true;
      } catch {
        // Missing file is not a secret leak.
      }
    }
    checks.push({
      name: 'secrets',
      ok: !secretFound,
      detail: secretFound ? 'possible secret found in MCP config' : 'no obvious secrets in MCP config',
    });

    const ok = checks.every((check) => check.ok);
    if (isJson) {
      ctx.stdout(JSON.stringify({ ok, checks }, null, 2) + '\n');
    } else {
      for (const check of checks) {
        ctx.stdout(`${check.ok ? '[ok]' : '[FAIL]'} ${check.name}: ${check.detail}`);
      }
    }
    return { exitCode: ok ? 0 : 1 };
  },
};
