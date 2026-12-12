// packages/cli/src/commands/tune.ts
//
// `kit tune` (PORT-7, ADR-0039): the guarded self-tuning loop.
//   analyze [--json]                Journal-derived scorecard + findings (agent-callable).
//   propose [--max <n>]             Create proposals from findings, capped (agent-callable).
//   status                          One line: runs analyzed, open/applied proposals, last evaluation.
//   list [--status <s>]             All proposals (or one status).
//   show <id>                       One proposal, full detail.
//   evaluate [<id>]                 Verdicts for applied proposals (baseline vs. after + guardrails).
//   apply <id> --by <name> --ref <PR/commit>   HUMAN-ONLY: snapshot baseline, journal the decision.
//   reject <id> --by <name> --reason <text>    HUMAN-ONLY: the change is not made.
//   keep <id> --by <name> [--force]           HUMAN-ONLY: the change stays (needs a usable evaluation).
//   revert <id> --by <name> --ref <PR/commit>  HUMAN-ONLY: the change is undone.
//
// Human-only follows ADR-0021 (mirrors accept-changes/lesson): the host
// DECLARES itself (--host or KIT_HOST); an undeclared invocation is a
// human. An agent-declared decision is refused with exit 3 BEFORE
// anything is touched: a proposal the agent applied to itself is not
// tuning, it is the agent re-writing its own guardrails.

import path from 'node:path';
import {
  analyzeTuning,
  decideTuningProposal,
  evaluateTuning,
  proposeTuning,
  tuningProposalsPath,
} from '@agentic-sdlc-kit/core';
import { promises as fs } from 'node:fs';
import type { JournalActor, TuningProposal } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit tune <subcommand> [options]

  analyze [--json]          The scorecard: metrics derived from completed runs'
                            journals + deterministic findings (agent-callable).
  propose [--max <n>]       Turn findings into proposals, capped at n new ones.
  status                    One line: open/applied proposals and evaluations.
  list [--status <s>]       All proposals (proposed|applied|rejected|kept|reverted).
  show <id>                 One proposal in full.
  evaluate [<id>]           Verdicts for applied proposals: improved/neutral/worse/
                            regressed quality, with quality guardrails.
  apply <id> --by <name> --ref <PR/commit>
                            HUMAN-ONLY: the change is made; baseline snapshot.
  reject <id> --by <name> --reason <text>
                            HUMAN-ONLY: the change is not made.
  keep <id> --by <name> [--force]
                            HUMAN-ONLY: keep the change (needs a usable evaluation).
  revert <id> --by <name> --ref <PR/commit>
                            HUMAN-ONLY: undo the change.

The analyzer reads only the kit's own journals; a proposal never changes
behavior until a human applies it, and every decision is journaled.
`;

/** Mirrors accept-changes.ts: the host DECLARES itself; undeclared is human. */
function resolveActor(argv: ReadonlyArray<string>): JournalActor {
  const i = argv.indexOf('--host');
  const fromFlag = i >= 0 ? argv[i + 1] : undefined;
  const host =
    fromFlag && !fromFlag.startsWith('-')
      ? fromFlag
      : process.env['KIT_HOST'] && process.env['KIT_HOST'].length > 0
        ? process.env['KIT_HOST']
        : undefined;
  return host !== undefined ? { kind: 'agent', host } : { kind: 'human' };
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit tune: ${message}\n`);
  return { exitCode, message };
}

function blocked(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`kit tune: ${message}\n`);
  return { exitCode: 3, message };
}

function flag(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  const v = i >= 0 ? argv[i + 1] : undefined;
  return v !== undefined && !v.startsWith('-') ? v : undefined;
}

const HUMAN_ONLY = (verb: string, id: string) =>
  `HUMAN_ONLY: ${verb} a tuning proposal is a human decision (ADR-0039). This invocation is ` +
  `declared as an agent host (--host or KIT_HOST) — clear the declaration and run ` +
  `\`kit tune ${verb} ${id}\` from a human terminal.`;

function renderMetricRow(name: string, value: number | undefined): string {
  if (value === undefined) return `  ${name.padEnd(32)} n/a`;
  const pct = name === 'first_pass_rate' || name === 'blocked_rate';
  return `  ${name.padEnd(32)} ${pct ? `${(value * 100).toFixed(0)}%` : value.toFixed(2)}`;
}

async function subAnalyze(ctx: CommandContext, root: string): Promise<CommandResult> {
  const res = await analyzeTuning(root);
  if (!res.ok) return fail(ctx, res.error.message);
  const a = res.value;
  if (ctx.argv.includes('--json')) {
    ctx.stdout(JSON.stringify(a, null, 2) + '\n');
    return { exitCode: 0 };
  }
  ctx.stdout(`completed runs analyzed: ${a.completedRuns} (${a.tasks} tasks)\n`);
  ctx.stdout('metrics:\n');
  for (const [name, value] of Object.entries(a.metrics)) ctx.stdout(renderMetricRow(name, value));
  if (a.completedRuns < 3 && a.findings.length === 0) {
    ctx.stdout(`\nNot enough completed runs for findings yet (need 3).\n`);
    return { exitCode: 0 };
  }
  if (a.findings.length === 0) {
    ctx.stdout('\nfindings: none — every metric is within its threshold.\n');
    return { exitCode: 0 };
  }
  ctx.stdout(`\nfindings (${a.findings.length}):\n`);
  for (const f of a.findings) {
    ctx.stdout(`  [${f.severity.toUpperCase()}] ${f.rule}: ${f.title}\n`);
    for (const e of f.evidence) ctx.stdout(`    - ${e}\n`);
    ctx.stdout(`    target: ${f.target}\n    change: ${f.action}\n`);
  }
  return { exitCode: 0 };
}

async function subPropose(ctx: CommandContext, root: string): Promise<CommandResult> {
  const analysis = await analyzeTuning(root);
  if (!analysis.ok) return fail(ctx, analysis.error.message);
  const maxFlag = flag(ctx.argv, '--max');
  const max = maxFlag !== undefined ? Number(maxFlag) : undefined;
  if (max !== undefined && (!Number.isInteger(max) || max < 1)) {
    return fail(ctx, '--max must be a positive integer', 2);
  }
  const res = await proposeTuning({ projectRoot: root, analysis: analysis.value, maxNew: max });
  if (!res.ok) return fail(ctx, res.error.message);
  const { created, skipped } = res.value;
  if (created.length === 0) {
    ctx.stdout(`no new proposals (${analysis.value.findings.length} findings; open rules are skipped; cap ${max ?? 3} per cycle)\n`);
    return { exitCode: 0 };
  }
  for (const p of created) {
    ctx.stdout(`${p.id}  ${p.rule}  ${p.title}\n`);
    ctx.stdout(`  a human decides: kit tune apply ${p.id} --by <name> --ref <PR> | kit tune reject ${p.id} --by <name> --reason <text>\n`);
  }
  if (skipped > 0) ctx.stdout(`(${skipped} finding(s) skipped: open rules or cap)\n`);
  return { exitCode: 0 };
}

async function readAll(root: string): Promise<TuningProposal[]> {
  try {
    const text = await fs.readFile(tuningProposalsPath(root), 'utf8');
    const json: unknown = JSON.parse(text);
    return Array.isArray(json) ? (json as TuningProposal[]) : [];
  } catch {
    return [];
  }
}

async function subStatus(ctx: CommandContext, root: string): Promise<CommandResult> {
  const all = await readAll(root);
  const open = all.filter((p) => p.status === 'proposed').length;
  const applied = all.filter((p) => p.status === 'applied');
  const analysis = await analyzeTuning(root);
  const runs = analysis.ok ? analysis.value.completedRuns : 'n/a';
  ctx.stdout(
    `tuning: ${open} proposed, ${applied.length} applied awaiting evaluation, ${all.length} total; ${runs} completed runs analyzed\n`,
  );
  for (const p of applied) {
    const ev = p.evaluation;
    if (ev !== undefined) {
      ctx.stdout(`  ${p.id}: evaluated '${ev.verdict}' (${ev.recommendation}) on ${ev.runsAfter} runs\n`);
    } else {
      ctx.stdout(`  ${p.id}: applied ${p.appliedAt} by ${p.appliedBy} — run 'kit tune evaluate ${p.id}' after more completed runs\n`);
    }
  }
  return { exitCode: 0 };
}

async function subList(ctx: CommandContext, root: string): Promise<CommandResult> {
  const status = flag(ctx.argv, '--status');
  const all = await readAll(root);
  if (all.length === 0) {
    ctx.stdout('no tuning proposals yet\n');
    return { exitCode: 0 };
  }
  for (const p of all) {
    if (status !== undefined && p.status !== status) continue;
    const ev = p.evaluation ? ` [${p.evaluation.verdict}]` : '';
    ctx.stdout(`${p.id}  ${p.status.padEnd(9)} ${p.rule.padEnd(14)} ${p.title}${ev}\n`);
  }
  return { exitCode: 0 };
}

async function subShow(ctx: CommandContext, root: string, id: string): Promise<CommandResult> {
  const all = await readAll(root);
  const p = all.find((x) => x.id === id);
  if (p === undefined) return fail(ctx, `no tuning proposal has id ${id}`);
  ctx.stdout(JSON.stringify(p, null, 2) + '\n');
  return { exitCode: 0 };
}

async function subEvaluate(ctx: CommandContext, root: string, id: string | undefined): Promise<CommandResult> {
  const res = await evaluateTuning(root, id !== undefined ? { id } : {});
  if (!res.ok) return fail(ctx, res.error.message);
  if (res.value.length === 0) {
    ctx.stdout(id !== undefined ? `nothing to evaluate for ${id}\n` : 'nothing to evaluate (no applied proposals)\n');
    return { exitCode: 0 };
  }
  for (const { proposal, evaluation } of res.value) {
    ctx.stdout(`${proposal.id}  ${proposal.title}\n`);
    ctx.stdout(`  runs since applied: ${evaluation.runsAfter} (need ${evaluation.needed})  verdict: ${evaluation.verdict}  recommendation: ${evaluation.recommendation}\n`);
    if (evaluation.changePct !== undefined) {
      ctx.stdout(`  ${proposal.metric}: ${evaluation.changePct > 0 ? '+' : ''}${evaluation.changePct}%\n`);
    }
    for (const b of evaluation.guardrailBreaches) ctx.stdout(`  GUARDRAIL: ${b}\n`);
  }
  return { exitCode: 0 };
}

async function subDecide(
  ctx: CommandContext,
  root: string,
  verb: 'apply' | 'reject' | 'keep' | 'revert',
  id: string,
): Promise<CommandResult> {
  const by = flag(ctx.argv, '--by');
  if (by === undefined) return fail(ctx, `${verb} needs --by <your name> (the human making the decision)`, 2);
  const actor = resolveActor(ctx.argv);
  if (actor.kind !== 'human') {
    return blocked(ctx, HUMAN_ONLY(verb, id));
  }
  const to = verb === 'apply' ? 'applied' : verb === 'reject' ? 'rejected' : verb === 'keep' ? 'kept' : 'reverted';
  const res = await decideTuningProposal({
    projectRoot: root,
    id,
    to,
    actor: { kind: 'human' },
    by,
    ref: verb === 'apply' || verb === 'revert' ? flag(ctx.argv, '--ref') : undefined,
    reason: verb === 'reject' ? flag(ctx.argv, '--reason') : undefined,
    force: verb === 'keep' ? ctx.argv.includes('--force') : undefined,
  });
  if (!res.ok) return fail(ctx, res.error.message);
  ctx.stdout(`${id} -> ${to} (by ${by})\n`);
  if (verb === 'apply') {
    ctx.stdout(`  baseline snapshotted; evaluate after more completed runs: kit tune evaluate ${id}\n`);
  } else if (verb === 'keep') {
    ctx.stdout(`  the change stays; the journal records the decision\n`);
  } else if (verb === 'revert') {
    ctx.stdout(`  the change is undone; the proposal is closed (history kept)\n`);
  }
  return { exitCode: 0 };
}

export const tuneCommand: Command = {
  name: 'tune',
  summary: 'Guarded self-tuning: journal-derived scorecards + proposals; human-only apply/reject/keep/revert (ADR-0039).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    switch (sub) {
      case 'analyze':
        return subAnalyze(ctx, root);
      case 'propose':
        return subPropose(ctx, root);
      case 'status':
        return subStatus(ctx, root);
      case 'list':
        return subList(ctx, root);
      case 'show': {
        const id = ctx.argv.filter((a) => !a.startsWith('-'))[1];
        if (id === undefined) return fail(ctx, 'show needs a proposal id', 2);
        return subShow(ctx, root, id);
      }
      case 'evaluate': {
        const id = ctx.argv.filter((a) => !a.startsWith('-'))[1];
        return subEvaluate(ctx, root, id);
      }
      case 'apply':
      case 'reject':
      case 'keep':
      case 'revert': {
        const id = ctx.argv.filter((a) => !a.startsWith('-'))[1];
        if (id === undefined) return fail(ctx, `${sub} needs a proposal id`, 2);
        return subDecide(ctx, root, sub, id);
      }
      default:
        return fail(ctx, `unknown subcommand '${sub}'`, 2);
    }
  },
};
