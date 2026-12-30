// packages/cli/src/commands/routing.ts
//
// `kit routing observe --file <obs.json>`, `kit routing table [--task T] [--min-samples N]` and
// `kit routing choose --task T [--model M] [--json]` (roadmap Phase 7, #48, ADR-0054). Observations are
// validated and appended under the gitignored state directory. The table is read-only: it shows every
// cell, and marks the ones that clear the minimum sample as eligible. `choose` makes one read-only decision
// for a task from that evidence and the project's routing section. Nothing here changes which model runs.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  aggregateObservations,
  appendObservations,
  chooseRouting,
  DEFAULT_MIN_SAMPLES,
  parseProfileFromYaml,
  readRoutingObservations,
} from '@agentic-sdlc-kit/core';
import {
  LearningTaskTypeSchema,
  MeasuredRoutingObservationSchema,
  RoutingModelSchema,
  type RoutingChoice,
  type RoutingSettingsSection,
} from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit routing <observe|table|choose>

  observe --file <obs.json>                    Validate and append one routing observation.
  table [--task T] [--min-samples N] [--json]  Show observed cells. Read-only: routing changes nothing.
  choose --task T [--model M] [--json]         Decide one routing choice from the evidence and the
                                               project's routing section. Read-only.
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

async function observe(ctx: CommandContext, root: string): Promise<CommandResult> {
  const file = flag(ctx.argv, '--file');
  if (file === undefined) return fail(ctx, 'observe needs --file <obs.json>', 2);
  let input: unknown;
  try {
    input = JSON.parse(await fs.readFile(path.resolve(ctx.cwd, file), 'utf8'));
  } catch (cause) {
    return fail(ctx, `cannot read ${file} as JSON: ${errorText(cause)}`);
  }
  const parsed = MeasuredRoutingObservationSchema.safeParse(input);
  if (!parsed.success) return fail(ctx, 'observation failed validation (no free text is accepted)');
  await appendObservations(root, [parsed.data]);
  ctx.stdout(`recorded ${parsed.data.id}\n`);
  return { exitCode: 0 };
}

async function table(ctx: CommandContext, root: string): Promise<CommandResult> {
  const read = await readRoutingObservations(root);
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

async function choose(ctx: CommandContext, root: string): Promise<CommandResult> {
  const task = flag(ctx.argv, '--task');
  if (task === undefined) return fail(ctx, 'choose needs --task <feature|fix|refactor|review|verify>', 2);
  const taskType = LearningTaskTypeSchema.safeParse(task);
  if (!taskType.success) return fail(ctx, `unknown task type "${task}"`, 2);
  // `flag` reads only the next argument, so a dangling `--model` or `--model=<M>` would be dropped and the
  // policy default decided in its place. An explicit model is refused in either form, never ignored.
  const model = flag(ctx.argv, '--model');
  if (ctx.argv.some((a) => a.startsWith('--model='))) {
    return fail(ctx, 'use --model <M>, not --model=<M>', 2);
  }
  if (ctx.argv.includes('--model') && model === undefined) {
    return fail(ctx, '--model needs a model identifier after it', 2);
  }
  if (model !== undefined && !RoutingModelSchema.safeParse(model).success) {
    return fail(ctx, `model "${model}" is not a model identifier`, 2);
  }
  const settings = await routingSettings(root);
  if (!settings.ok) return fail(ctx, settings.error);
  const decision = await chooseRouting(root, {
    taskType: taskType.data,
    requestedModel: model,
    settings: settings.value,
  });
  if (!decision.ok) return fail(ctx, decision.error);
  ctx.stdout(ctx.argv.includes('--json') ? `${JSON.stringify(decision.value, null, 2)}\n` : describeChoice(decision.value));
  return { exitCode: 0 };
}

/**
 * The project's routing section. No profile file asks for nothing. A profile that does not parse is refused,
 * so a broken policy is never silently replaced by the defaults.
 */
async function routingSettings(
  root: string,
): Promise<{ ok: true; value: RoutingSettingsSection | undefined } | { ok: false; error: string }> {
  let yaml: string;
  try {
    yaml = await fs.readFile(path.join(root, '.ai-kit', 'project.yml'), 'utf8');
  } catch (cause) {
    if ((cause as { code?: string }).code === 'ENOENT') return { ok: true, value: undefined };
    return { ok: false, error: `cannot read project.yml: ${errorText(cause)}` };
  }
  const parsed = parseProfileFromYaml(yaml);
  if (!parsed.ok) return { ok: false, error: `project.yml is invalid: ${parsed.error.message}` };
  return { ok: true, value: parsed.value.routing };
}

/** The decision in plain words: the mode, the model and effort, the rule that decided, and the evidence. */
function describeChoice(choice: RoutingChoice): string {
  const named =
    choice.model === null
      ? 'no model named'
      : `model ${choice.model}${choice.effort === null ? '' : ` (${choice.effort})`}`;
  const lines = [`mode ${choice.mode}: ${named}`, `precedence ${choice.precedence}: ${choice.reason}`];
  const s = choice.suggestion;
  if (s !== null) {
    lines.push(
      `table suggests ${s.model} (${s.effort}): n=${s.n}, success ${(s.successRate * 100).toFixed(1)}%, median cost ${s.medianCostUnits}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit routing: ${message}\n`);
  return { exitCode, message };
}

export const routingCommand: Command = {
  name: 'routing',
  summary: 'Record model-routing observations, show the measured table, and decide a routing choice (roadmap Phase 7).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    if (sub === 'observe') return observe(ctx, root);
    if (sub === 'table') return table(ctx, root);
    if (sub === 'choose') return choose(ctx, root);
    return fail(ctx, `unknown subcommand "${sub}"\n${HELP}`, 2);
  },
};
