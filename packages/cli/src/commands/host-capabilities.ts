// packages/cli/src/commands/host-capabilities.ts
//
// `kit host capabilities [--json]`: read-only host capability matrix.

import type { Command, CommandContext, CommandResult } from './types.js';

const CAPABILITIES = [
  { capability: 'Mods', claudeCode: true, openCode: false, cursor: false, codex: false, antigravity: 'partial' },
  { capability: 'Hooks', claudeCode: true, openCode: 'partial', cursor: false, codex: false, antigravity: 'partial' },
  { capability: 'Panes/UI', claudeCode: true, openCode: false, cursor: false, codex: false, antigravity: false },
  { capability: 'Slash commands', claudeCode: true, openCode: false, cursor: false, codex: false, antigravity: false },
  { capability: 'Kit CLI', claudeCode: true, openCode: true, cursor: true, codex: true, antigravity: true },
  { capability: 'Kit MCP', claudeCode: true, openCode: true, cursor: true, codex: true, antigravity: true },
  { capability: 'RFE', claudeCode: true, openCode: true, cursor: true, codex: true, antigravity: true },
  { capability: 'Memory', claudeCode: true, openCode: true, cursor: true, codex: true, antigravity: true },
];

export const hostCapabilitiesCommand: Command = {
  name: 'host-capabilities',
  summary: 'Show host capability differences.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout('Usage: kit host capabilities [--json]\n');
      return { exitCode: 0 };
    }
    const isJson = ctx.argv.includes('--json');
    if (isJson) {
      ctx.stdout(JSON.stringify(CAPABILITIES, null, 2) + '\n');
    } else {
      ctx.stdout('Capability          Claude  OpenCode  Cursor  Codex  Antigravity');
      for (const row of CAPABILITIES) {
        ctx.stdout(`${row.capability.padEnd(19)} ${String(row.claudeCode).padEnd(7)} ${String(row.openCode).padEnd(9)} ${String(row.cursor).padEnd(7)} ${String(row.codex).padEnd(6)} ${row.antigravity}`);
      }
    }
    return { exitCode: 0 };
  },
};
