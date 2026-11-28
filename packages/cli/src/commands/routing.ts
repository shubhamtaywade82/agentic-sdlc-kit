// packages/cli/src/commands/routing.ts
//
// `kit routing observe --file <obs.json>` and `kit routing table [--task T] [--min-samples N]`
// (roadmap Phase 7, #48). Observations are validated and appended under the gitignored state
// directory. The table is read-only: it shows every cell, and marks the ones that clear the minimum
// sample as eligible. Nothing here changes which model runs.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { aggregateObservations, DEFAULT_MIN_SAMPLES, kitStateRoot } from '@agentic-sdlc-kit/core';
import { MeasuredRoutingObservationSchema, type MeasuredRoutingObservation } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit routing <observe|table>

  observe --file <obs.json>                  Validate and append one routing observation.
  table [--task T] [--min-samples N] [--json] Show observed cells. Read-only: routing changes nothing.
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function storeFile(root: string): string {
  return path.join(kitStateRoot(root), 'state', 'routing', 'observations.jsonl');
}

async function readAll(root: string): Promise<{ ok: true; value: MeasuredRoutingObservation[] } | { ok: false; error: string }> {
  let text: string;
  try {
    text = await fs.readFile(storeFile(root), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return { ok: true, value: [] };
    return { ok: false, error: `cannot read routing observations: ${cause instanceof Error ? cause.message : String(cause)}` };
  }
  const out: MeasuredRoutingObservation[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.trim() === '') continue;
    const parsed = MeasuredRoutingObservationSchema.safeParse(JSON.parse(line));
    if (!parsed.success) return { ok: false, error: `routing observation line ${i + 1} failed validation` };
    out.push(parsed.data);
  }
  return { ok: true, value: out };
}

async function observe(ctx: CommandContext, root: string): Promise<CommandResult> {
  const file = flag(ctx.argv, '--file');
  if (file === undefined) return fail(ctx, 'observe needs --file <obs.json>', 2);
  let input: unknown;
  try {
    input = JSON.parse(await fs.readFile(path.resolve(ctx.cwd, file), 'utf8'));
  } catch (cause) {
    return fail(ctx, `cannot read ${file} as JSON: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const parsed = MeasuredRoutingObservationSchema.safeParse(input);
  if (!parsed.success) return fail(ctx, 'observation failed validation (no free text is accepted)');
  await fs.mkdir(path.dirname(storeFile(root)), { recursive: true });
  await fs.appendFile(storeFile(root), `${JSON.stringify(parsed.data)}\n`, 'utf8');
  ctx.stdout(`recorded ${parsed.data.id}\n`);
  return { exitCode: 0 };
}

async function table(ctx: CommandContext, root: string): Promise<CommandResult> {
  const read = await readAll(root);
  if (!read.ok) return fail(ctx, read.error);
  const minSamples = Number(flag(ctx.argv, '--min-samples') ?? DEFAULT_MIN_SAMPLES);
  const task = flag(ctx.argv, '--task');
  const cells = aggregateObservations(read.value).filter((c) => task === undefined || c.taskType === task);
  const rows = cells.map((c) => ({ ...c, eligible: c.n >= minSamples }));
  if (ctx.argv.includes('--json')) {
    ctx.stdout(`${JSON.stringify({ minSamples, cells: rows }, null, 2)}\n`);
    return { exitCode: 0 };
  }
  if (rows.length === 0) ctx.stdout('No routing observations yet.\n');
  for (const c of rows) {
    const rate = `${(c.successRate * 100).toFixed(1)}%`;
    const interval = `${(c.interval95.low * 100).toFixed(1)}%–${(c.interval95.high * 100).toFixed(1)}%`;
    ctx.stdout(
      `${c.taskType.padEnd(9)} ${c.model.padEnd(22)} ${c.effort.padEnd(7)} n=${String(c.n).padEnd(4)} success ${rate} (95% ${interval}) cost ${c.medianCostUnits} ${c.eligible ? 'eligible' : `sparse (<${minSamples})`}\n`,
    );
  }
  return { exitCode: 0 };
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit routing: ${message}\n`);
  return { exitCode, message };
}

export const routingCommand: Command = {
  name: 'routing',
  summary: 'Record model-routing observations and show the measured table (roadmap Phase 7).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    if (sub === 'observe') return observe(ctx, root);
    if (sub === 'table') return table(ctx, root);
    return fail(ctx, `unknown subcommand "${sub}"\n${HELP}`, 2);
  },
};
