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
  diffBaseline,
  evaluateConstitution,
  draftBaselineEntries,
  explainRule,
  listRepoFiles,
  loadBaseline,
  loadRules,
  profileStacks,
  resolveRules,
  writeBaseline,
  type ConstitutionEvaluation,
} from '@agentic-sdlc-kit/core';
import {
  BaselineDiffSchema,
  RuleExplanationSchema,
  type Baseline,
  type BaselineDiff,
  type Result,
  type RuleExplanation,
} from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';
import { formatRuleResultLine, formatViolationLines } from './rules-format.js';
import { constitutionAdapters } from '../application/rule-adapters/index.js';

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
  const evaluation = await evaluateConstitution({ projectRoot: root, stacks, adapters: constitutionAdapters() });
  if (!evaluation.ok) return fail(ctx, evaluation.error.message);
  printEvaluation(ctx, evaluation.value, ctx.argv.includes('--json'));
  return { exitCode: evaluation.value.gate === 'passed' ? 0 : 1 };
}

function diffLines(diff: Pick<BaselineDiff, 'added' | 'removed' | 'changed'>): string[] {
  const entry = (e: { ruleId: string; path: string; count: number }): string =>
    `${e.ruleId}  ${e.path}  x${e.count}`;
  const lines: string[] = [];
  if (diff.added.length > 0) {
    lines.push('Added (loosens the gate; requires --accept):');
    lines.push(...diff.added.map((e) => `  + ${entry(e)}`));
  }
  if (diff.removed.length > 0) {
    lines.push('Removed (tightens the gate):');
    lines.push(...diff.removed.map((e) => `  - ${entry(e)}`));
  }
  if (diff.changed.length > 0) {
    lines.push('Changed:');
    lines.push(...diff.changed.map((c) => `  ~ ${c.after.ruleId}  ${c.after.path}  x${c.before.count} -> x${c.after.count}`));
  }
  return lines;
}

async function runBaseline(ctx: CommandContext, root: string): Promise<CommandResult> {
  const stacks = csv(flagValue(ctx.argv, '--stack')) ?? (await profileStacks(root));
  const evaluation = await evaluateConstitution({ projectRoot: root, stacks, ignoreBaseline: true, adapters: constitutionAdapters() });
  if (!evaluation.ok) return fail(ctx, evaluation.error.message);
  const proposed = draftBaselineEntries(evaluation.value.results);
  const current = await loadBaseline(root);
  if (!current.ok) return fail(ctx, current.error.message);
  const diff = diffBaseline(current.value.entries, proposed);
  const changes = diff.added.length + diff.removed.length + diff.changed.length;
  const accept = ctx.argv.includes('--accept') && changes > 0;
  const unbaselinable = evaluation.value.results.filter((r) => r.outcome !== 'violations' && r.outcome !== 'passed');

  if (ctx.argv.includes('--json')) {
    const payload: BaselineDiff = BaselineDiffSchema.parse({
      schemaVersion: 1,
      added: diff.added,
      removed: diff.removed,
      changed: diff.changed,
      accepted: false,
    });
    ctx.stdout(`${JSON.stringify({ ...payload, accepted: accept })}\n`);
  }
  if (!accept) {
    if (!ctx.argv.includes('--json')) {
      const header = changes === 0
        ? 'Baseline already matches the current violations. Nothing to accept.'
        : `Baseline diff: ${diff.added.length} added, ${diff.removed.length} removed, ${diff.changed.length} changed. Re-run with --accept to write it.`;
      ctx.stdout(`${header}\n`);
      for (const line of diffLines(diff)) ctx.stdout(`${line}\n`);
      for (const r of unbaselinable) ctx.stdout(`  cannot baseline: ${formatRuleResultLine(r).trim()}\n`);
    }
    return { exitCode: 0 };
  }

  const head = await gitHead(root);
  if (!head.ok) return fail(ctx, head.error.message);
  const baseline: Baseline = { schemaVersion: 1, capturedAt: new Date().toISOString(), revision: head.value, entries: proposed };
  const written = await writeBaseline(root, baseline);
  if (!written.ok) return fail(ctx, written.error.message);
  if (!ctx.argv.includes('--json')) {
    ctx.stdout(`Wrote ${proposed.length} entr${proposed.length === 1 ? 'y' : 'ies'} to ${path.relative(root, written.value)}\n`);
  }
  return { exitCode: 0 };
}

/** Non-flag arguments, skipping the value that follows --stack or --files. */
function positionalArgs(argv: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--stack' || arg === '--files') {
      i += 1;
    } else if (!arg.startsWith('-')) {
      out.push(arg);
    }
  }
  return out;
}

function explanationLines(e: RuleExplanation): string[] {
  const commit = (c: { sha: string; author: string; date: string; subject: string } | null): string =>
    c === null ? 'none (no committed history)' : `${c.sha.slice(0, 12)} ${c.date.slice(0, 10)} ${c.author}: ${c.subject}`;
  const r = e.rule;
  const scope = [`paths ${r.scope.paths.join(', ')}`];
  if (r.scope.exclude.length > 0) scope.push(`exclude ${r.scope.exclude.join(', ')}`);
  if (r.scope.stacks.length > 0) scope.push(`stacks ${r.scope.stacks.join(', ')}`);
  return [
    `${r.id}  ${r.status}  ${r.mode}  ${r.check.kind}`,
    `  title:       ${r.title}`,
    `  statement:   ${r.statement}`,
    `  rationale:   ${r.rationale}`,
    `  scope:       ${scope.join('; ')}`,
    `  owner:       ${r.owner}   source: ${r.source}`,
    ...(r.origin ? [`  origin:      ${r.origin.path}${r.origin.line ? `:${r.origin.line}` : ''} (kit onboard)`] : []),
    `  file:        ${e.file}`,
    `  introduced:  ${commit(e.introducedIn)}`,
    `  last change: ${commit(e.lastChangedIn)}`,
    `  applies to:  ${e.matchedFiles} file(s) in the repository`,
  ];
}

async function runExplain(ctx: CommandContext, root: string): Promise<CommandResult> {
  const id = positionalArgs(ctx.argv)[1];
  if (id === undefined) return fail(ctx, 'usage: kit rules explain <RULE-ID> [--json]', 2);
  const res = await explainRule(root, id);
  if (!res.ok) return fail(ctx, res.error.message);
  const payload = RuleExplanationSchema.parse(res.value);
  if (ctx.argv.includes('--json')) {
    ctx.stdout(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    for (const line of explanationLines(payload)) ctx.stdout(`${line}\n`);
  }
  return { exitCode: 0 };
}

const HELP = `Usage: kit rules <list|resolve|evaluate|baseline> [options]

  list                     Show loaded engineering rules.
  resolve [--files a,b]    Show rules that apply to the files (default: all repo files).
          [--stack s,t]    Stacks (default: from .ai-kit/project.yml).
  evaluate [--json]        Evaluate applicable rules. Exit 1 when the gate fails or is blocked.
  explain <RULE-ID>        Show a rule, where it came from in git history, and what it applies to.
  baseline [--accept]      Show the baseline diff; --accept writes baseline.json (git revision required).

Rules live in .ai-kit/constitution/rules/*.yml (ADR-0023).
`;

export const rulesCommand: Command = {
  name: 'rules',
  summary: 'List, explain, resolve, evaluate, and baseline engineering rules (ADR-0023).',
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
      case 'explain':
        return runExplain(ctx, root);
      default:
        return fail(ctx, `unknown subcommand "${sub}"\n${HELP}`, 2);
    }
  },
};
