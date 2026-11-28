// packages/cli/src/commands/bench.ts
//
// `kit bench run --suite <dir> [--out <file>] [--json]` and `kit bench report --from <file> [--md]`.
// Results separate infrastructure errors from agent failures, and the hold-out split from the tune
// split. The success rate excludes infrastructure errors.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { loadSuite, renderMarkdown } from '@agentic-sdlc-kit/core';
import { BenchReportSchema } from '@agentic-sdlc-kit/contracts';
import { runSuite } from '../application/bench/harness.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit bench <run|report>

  run --suite <dir> [--out <file>] [--json]   Run every task in a suite, each in a disposable worktree.
  report --from <file> [--md]                 Show a saved report as text or Markdown.

Runners and acceptance commands execute the repository under test. The worktree isolates the
working tree, not the process: this is not a sandbox.
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit bench: ${message}\n`);
  return { exitCode, message };
}

async function runCommand(ctx: CommandContext): Promise<CommandResult> {
  const suiteDir = flag(ctx.argv, '--suite');
  if (suiteDir === undefined) return fail(ctx, 'run needs --suite <dir>', 2);
  const loaded = await loadSuite(path.resolve(ctx.cwd, suiteDir));
  if (!loaded.ok) return fail(ctx, loaded.error.message);
  const report = await runSuite(loaded.value, new Date());
  const text = ctx.argv.includes('--json') ? `${JSON.stringify(report, null, 2)}\n` : renderMarkdown(report);
  const out = flag(ctx.argv, '--out');
  if (out !== undefined) await fs.writeFile(path.resolve(ctx.cwd, out), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  ctx.stdout(text);
  return { exitCode: 0 };
}

async function reportCommand(ctx: CommandContext): Promise<CommandResult> {
  const from = flag(ctx.argv, '--from');
  if (from === undefined) return fail(ctx, 'report needs --from <file>', 2);
  let json: unknown;
  try {
    json = JSON.parse(await fs.readFile(path.resolve(ctx.cwd, from), 'utf8'));
  } catch (cause) {
    return fail(ctx, `cannot read ${from}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const parsed = BenchReportSchema.safeParse(json);
  if (!parsed.success) return fail(ctx, `${from} is not a valid benchmark report`);
  ctx.stdout(ctx.argv.includes('--md') ? renderMarkdown(parsed.data) : `${JSON.stringify(parsed.data, null, 2)}\n`);
  return { exitCode: 0 };
}

export const benchCommand: Command = {
  name: 'bench',
  summary: 'Run the agent regression benchmark suite, or show a saved report (roadmap Phase 5).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    if (sub === 'run') return runCommand(ctx);
    if (sub === 'report') return reportCommand(ctx);
    return fail(ctx, `unknown subcommand "${sub}"\n${HELP}`, 2);
  },
};
