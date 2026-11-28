// packages/cli/src/commands/rules.ts
//
// `kit rules list|resolve|evaluate|baseline [--json]` (ADR-0023 M1).
//
//   list                    Loaded rules, status and mode.
//   resolve [--files a,b]   Rules that apply to the files (default: all).
//           [--stack s,t]   Stacks (default: from .ai-kit/project.yml).
//   evaluate                Evaluate every applicable rule. Exit 1 on a
//                           failed or blocked gate.
//   baseline [--accept]    Preview the violations a baseline would accept.
//                           Writes .ai-kit/constitution/baseline.json only
//                           with --accept, at the current git revision.

import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  evaluateConstitution,
  draftBaselineEntries,
  listRepoFiles,
  loadRules,
  profileStacks,
  resolveRules,
  writeBaseline,
  type ConstitutionEvaluation,
} from '@agentic-sdlc-kit/core';
import type { Baseline, Result } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';
import { formatRuleResultLine, formatViolationLines } from './rules-format.js';

const execFileAsync = promisify(execFile);

function flagValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function csv(value: string | undefined): string[] | undefined {
  return value === undefined ? undefined : value.split(',').map((s) => s.trim()).filter(Boolean);
}

async function allRepoFiles(root: string): Promise<readonly string[] | null> {
  const listed = await listRepoFiles(root);
  return listed.ok ? listed.value : null;
}

async function gitHead(root: string): Promise<Result<string>> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: root });
    const sha = stdout.trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`unexpected HEAD: ${sha}`);
    return { ok: true, value: sha };
  } catch (cause) {
    return {
      ok: false,
      error: { code: 'INTERNAL', message: 'a git revision is required to write a baseline (git rev-parse HEAD failed)', cause },
    };
  }
}

function fail(ctx: CommandContext, message: string, exitCode = 1): CommandResult {
  ctx.stderr(`kit rules: ${message}\n`);
  return { exitCode, message };
}

async function runList(ctx: CommandContext, root: string): Promise<CommandResult> {
  const loaded = await loadRules(root);
  if (!loaded.ok) return fail(ctx, loaded.error.message);
  if (!loaded.value.rulesDirPresent) {
    ctx.stdout('No constitution found at .ai-kit/constitution/rules.\n');
    return { exitCode: 0 };
  }
  const rules = loaded.value.rules.map((l) => l.rule);
  if (ctx.argv.includes('--json')) {
    ctx.stdout(`${JSON.stringify(rules, null, 2)}\n`);
  } else {
    for (const r of rules) ctx.stdout(`${r.id.padEnd(30)} ${r.status.padEnd(10)} ${r.mode.padEnd(9)} ${r.check.kind}\n`);
  }
  return { exitCode: 0 };
}

async function runResolve(ctx: CommandContext, root: string): Promise<CommandResult> {
  const loaded = await loadRules(root);
  if (!loaded.ok) return fail(ctx, loaded.error.message);
  const explicitFiles = csv(flagValue(ctx.argv, '--files'));
  const files: readonly string[] | null = explicitFiles ?? (await allRepoFiles(root));
  if (files === null) return fail(ctx, 'cannot enumerate repository files');
  const explicitStacks = csv(flagValue(ctx.argv, '--stack'));
  const stacks: readonly string[] = explicitStacks ?? (await profileStacks(root));
  const resolved = resolveRules(loaded.value.rules.map((l) => l.rule), { files, stacks });
  if (!resolved.ok) return fail(ctx, resolved.error.message);
  if (ctx.argv.includes('--json')) {
    ctx.stdout(
      `${JSON.stringify(resolved.value.map((r) => ({ ruleId: r.rule.id, matchedFiles: r.matchedFiles })), null, 2)}\n`,
    );
  } else {
    for (const r of resolved.value) ctx.stdout(`${r.rule.id}: ${r.matchedFiles.length} file(s)\n`);
    if (resolved.value.length === 0) ctx.stdout('No rules apply.\n');
  }
  return { exitCode: 0 };
}

function printEvaluation(ctx: CommandContext, evaluation: ConstitutionEvaluation, json: boolean): void {
  if (json) {
    ctx.stdout(`${JSON.stringify(evaluation, null, 2)}\n`);
    return;
  }
  ctx.stdout(`Gate: ${evaluation.gate.toUpperCase()}\n`);
  for (const r of evaluation.results) {
    ctx.stdout(`${formatRuleResultLine(r)}\n`);
    for (const line of formatViolationLines(r)) ctx.stdout(`${line}\n`);
  }
  if (evaluation.results.length === 0) ctx.stdout('  (no applicable rules)\n');
}

async function runEvaluate(ctx: CommandContext, root: string): Promise<CommandResult> {
  const stacks = csv(flagValue(ctx.argv, '--stack')) ?? (await profileStacks(root));
  const evaluation = await evaluateConstitution({ projectRoot: root, stacks });
  if (!evaluation.ok) return fail(ctx, evaluation.error.message);
  printEvaluation(ctx, evaluation.value, ctx.argv.includes('--json'));
  return { exitCode: evaluation.value.gate === 'passed' ? 0 : 1 };
}

async function runBaseline(ctx: CommandContext, root: string): Promise<CommandResult> {
  const stacks = csv(flagValue(ctx.argv, '--stack')) ?? (await profileStacks(root));
  const evaluation = await evaluateConstitution({ projectRoot: root, stacks, ignoreBaseline: true });
  if (!evaluation.ok) return fail(ctx, evaluation.error.message);
  const entries = draftBaselineEntries(evaluation.value.results);
  const unbaselinable = evaluation.value.results.filter((r) => r.outcome !== 'violations' && r.outcome !== 'passed');
  if (!ctx.argv.includes('--accept')) {
    ctx.stdout(`${entries.length} baseline entr${entries.length === 1 ? 'y' : 'ies'} would be accepted.\n`);
    for (const r of unbaselinable) ctx.stdout(`  cannot baseline: ${formatRuleResultLine(r).trim()}\n`);
    ctx.stdout('Re-run with --accept to write .ai-kit/constitution/baseline.json.\n');
    return { exitCode: 0 };
  }
  const head = await gitHead(root);
  if (!head.ok) return fail(ctx, head.error.message);
  const baseline: Baseline = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    revision: head.value,
    entries,
  };
  const written = await writeBaseline(root, baseline);
  if (!written.ok) return fail(ctx, written.error.message);
  ctx.stdout(`Wrote ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} to ${path.relative(root, written.value)}\n`);
  return { exitCode: 0 };
}

const HELP = `Usage: kit rules <list|resolve|evaluate|baseline> [options]

  list                     Show loaded engineering rules.
  resolve [--files a,b]    Show rules that apply to the files (default: all repo files).
          [--stack s,t]    Stacks (default: from .ai-kit/project.yml).
  evaluate [--json]        Evaluate applicable rules. Exit 1 when the gate fails or is blocked.
  baseline [--accept]      Preview accepted violations; --accept writes baseline.json.

Rules live in .ai-kit/constitution/rules/*.yml (ADR-0023).
`;

export const rulesCommand: Command = {
  name: 'rules',
  summary: 'List, resolve, evaluate, and baseline engineering rules (ADR-0023).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const sub = ctx.argv.find((a) => !a.startsWith('-'));
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h') || sub === undefined) {
      ctx.stdout(HELP);
      return { exitCode: sub === undefined && !ctx.argv.includes('--help') ? 2 : 0 };
    }
    const root = path.resolve(ctx.cwd);
    switch (sub) {
      case 'list':
        return runList(ctx, root);
      case 'resolve':
        return runResolve(ctx, root);
      case 'evaluate':
        return runEvaluate(ctx, root);
      case 'baseline':
        return runBaseline(ctx, root);
      default:
        return fail(ctx, `unknown subcommand "${sub}"\n${HELP}`, 2);
    }
  },
};
