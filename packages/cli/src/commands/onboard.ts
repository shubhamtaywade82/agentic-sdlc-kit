// packages/cli/src/commands/onboard.ts
//
// `kit onboard [path] [--dry-run] [--json]` (ADR-0023 §7).
// Reports the standards a repository already declares (--dry-run writes
// nothing). Without --dry-run it adds proposed rules under .ai-kit/constitution
// and records the baseline at the current git revision. It never overwrites.

import path from 'node:path';
import { runOnboardDryRun, writeOnboardProposals } from '@agentic-sdlc-kit/core';
import type { OnboardReport, OnboardWriteResult } from '@agentic-sdlc-kit/contracts';
import { constitutionAdapters } from '../application/rule-adapters/index.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit onboard [path] [--dry-run] [--json]

  --dry-run   Report the standards this repository already declares. Writes nothing.
  (default)   Add proposed rules to .ai-kit/constitution/rules and, if none exists,
              write the baseline pinned to the current git revision. Existing
              rules and baseline are never overwritten. Requires a git commit.
  --json      Emit the result as JSON.

Proposed rules are status "proposed" and mode "off": they affect nothing until
a person reviews them and changes their mode.
`;

function renderWriteResult(result: OnboardWriteResult): string {
  const list = (ids: readonly string[]): string => (ids.length > 0 ? ids.join(', ') : 'none');
  return [
    'Onboarding write: proposed rules added under .ai-kit/constitution/rules.',
    `Revision:             ${result.revision}`,
    `Rules written:        ${list(result.rulesWritten)}`,
    `Already proposed:     ${list(result.rulesAlreadyProposed)}`,
    `Stale proposals:      ${list(result.staleProposals)}`,
    `Baseline:             ${result.baseline.status} (${result.baseline.entries} accepted entr${result.baseline.entries === 1 ? 'y' : 'ies'})`,
    '',
    'Review the proposed rules, then change their mode (shadow, advisory or blocking) to enforce them.',
    '',
  ].join('\n');
}

function list(values: readonly string[]): string {
  return values.length > 0 ? values.join(', ') : 'none detected';
}

function renderSources(report: OnboardReport): string[] {
  if (report.sources.length === 0) return ['  none found'];
  return report.sources.map((s) => {
    const state = s.parsed ? 'parsed' : 'not parsed';
    const note = s.note ? ` — ${s.note}` : '';
    return `  ${s.kind.padEnd(18)} ${s.path.padEnd(30)} ${state}${note}`;
  });
}

function renderCandidates(report: OnboardReport): string[] {
  if (report.candidates.length === 0) return ['  none'];
  return report.candidates.map((c) => {
    const at = c.source.line !== undefined ? `:${c.source.line}` : '';
    return `  [${c.kind}] ${c.source.path}${at}  ${c.statement}`;
  });
}

function renderDecisions(report: OnboardReport): string[] {
  if (report.decisions.length === 0) return ['  none found'];
  return report.decisions.map((d) => `  ${d.id}  ${d.title}  (${d.path})`);
}

function renderConflicts(report: OnboardReport): string[] {
  if (report.conflicts.length === 0) return ['  none'];
  return report.conflicts.map((c) => `  [${c.kind}] ${c.paths.join(', ')}  ${c.detail}`);
}

function renderMissingTools(report: OnboardReport): string[] {
  if (report.missingTools.length === 0) return ['  none'];
  return report.missingTools.map((t) => `  ${t.tool}  (named in ${t.declaredIn})`);
}

function renderNotes(report: OnboardReport): string[] {
  return report.notes.map((n) => `  ${n.severity}: ${n.message}`);
}

export function renderOnboardReport(report: OnboardReport): string {
  return [
    'Onboarding dry run: nothing was written.',
    `Revision:         ${report.revision ?? 'not a git repository'}`,
    `Stacks:           ${list(report.stacks)}`,
    `Package managers: ${list(report.packageManagers)}`,
    `Test frameworks:  ${list(report.testFrameworks)}`,
    `CI:               ${report.hasCi ? 'yes' : 'no'}`,
    '',
    'Declared sources:',
    ...renderSources(report),
    '',
    `Candidate standards (proposed, not enforced): ${report.candidates.length}`,
    ...renderCandidates(report),
    '',
    `Decision records: ${report.decisions.length}`,
    ...renderDecisions(report),
    '',
    `Declaration conflicts: ${report.conflicts.length}`,
    ...renderConflicts(report),
    '',
    'Tools named in configuration but not installed (depends on this machine):',
    ...renderMissingTools(report),
    '',
    'Notes:',
    ...(report.notes.length > 0 ? renderNotes(report) : ['  none']),
    '',
    `Files written: ${report.filesWritten}`,
    '',
  ].join('\n');
}

async function runDryRun(ctx: CommandContext, target: string, json: boolean): Promise<CommandResult> {
  const result = await runOnboardDryRun(target);
  if (!result.ok) {
    ctx.stderr(`kit onboard: ${result.error.message}\n`);
    return { exitCode: 1, message: result.error.message };
  }
  ctx.stdout(json ? `${JSON.stringify(result.value, null, 2)}\n` : renderOnboardReport(result.value));
  return { exitCode: 0 };
}

async function runWrite(ctx: CommandContext, target: string, json: boolean): Promise<CommandResult> {
  const result = await writeOnboardProposals(target, { adapters: constitutionAdapters() });
  if (!result.ok) {
    ctx.stderr(`kit onboard: ${result.error.message}\n`);
    return { exitCode: 1, message: result.error.message };
  }
  ctx.stdout(json ? `${JSON.stringify(result.value, null, 2)}\n` : renderWriteResult(result.value));
  return { exitCode: 0 };
}

export const onboardCommand: Command = {
  name: 'onboard',
  summary: 'Report declared standards (--dry-run) or add proposed rules and a baseline.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(HELP);
      return { exitCode: 0 };
    }
    const target = path.resolve(ctx.cwd, ctx.argv.find((a) => !a.startsWith('-')) ?? '.');
    const json = ctx.argv.includes('--json');
    if (ctx.argv.includes('--dry-run')) return runDryRun(ctx, target, json);
    return runWrite(ctx, target, json);
  },
};
