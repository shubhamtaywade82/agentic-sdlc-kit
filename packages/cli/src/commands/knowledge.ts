// packages/cli/src/commands/knowledge.ts
//
// `kit knowledge export --dry-run --namespace <name> [--json]` (ADR-0027, ADR-0030). Shows which
// graduated memory entries this repository would share, after the secret scan. Only --dry-run exists:
// there is no transport, and nothing is pushed or written.

import path from 'node:path';
import { knowledgeExportDryRun } from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit knowledge export --dry-run --namespace <name> [--json]

  Shows the graduated memory entries this repository would share, after a secret scan. Only entries
  that a hold-out bench delta graduated are considered (ADR-0030). Nothing is written and nothing is
  sent: the transport is not built.
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

export const knowledgeCommand: Command = {
  name: 'knowledge',
  summary: 'Show the graduated memory this repository would share, dry run only (ADR-0027).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || ctx.argv.length === 0) {
      ctx.stdout(HELP);
      return { exitCode: 0 };
    }
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (sub !== 'export') {
      ctx.stderr(`kit knowledge: unknown subcommand "${sub ?? ''}"\n${HELP}`);
      return { exitCode: 2, message: 'unknown subcommand' };
    }
    if (!ctx.argv.includes('--dry-run')) {
      ctx.stderr('kit knowledge export: only --dry-run exists; the transport is not built (ADR-0027)\n');
      return { exitCode: 2, message: 'dry run required' };
    }
    const namespace = flag(ctx.argv, '--namespace');
    if (namespace === undefined) {
      ctx.stderr('kit knowledge export: --namespace <name> is required\n');
      return { exitCode: 2, message: 'namespace required' };
    }
    const res = await knowledgeExportDryRun(path.resolve(ctx.cwd), namespace);
    if (!res.ok) {
      ctx.stderr(`kit knowledge export: ${res.error.message}\n`);
      return { exitCode: 1, message: res.error.message };
    }
    if (ctx.argv.includes('--json')) {
      ctx.stdout(`${JSON.stringify(res.value, null, 2)}\n`);
      return { exitCode: 0 };
    }
    const m = res.value;
    const lines = [
      `Dry run for namespace ${m.namespace}: nothing written, nothing sent.`,
      `Scanned ${m.scanned} memory ${m.scanned === 1 ? 'entry' : 'entries'}: ${m.shared.length} exportable, ${m.keptLocal} kept local, ${m.refused.length} refused by the secret scan.`,
      ...m.shared.map((s) => `  share  ${s.id}  ${s.title}`),
      ...m.refused.map((r) => `  refuse ${r.id}  ${r.reason}`),
    ];
    ctx.stdout(`${lines.join('\n')}\n`);
    return { exitCode: 0 };
  },
};
