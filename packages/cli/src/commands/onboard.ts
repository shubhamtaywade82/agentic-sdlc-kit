// packages/cli/src/commands/onboard.ts
//
// `kit onboard [path] --dry-run [--json]` (ADR-0023 §7).
// Reports the standards a repository already declares. Only --dry-run exists:
// writing proposed rules and a baseline is not implemented, so a run without
// --dry-run is refused rather than guessed at.

import path from 'node:path';
import { runOnboardDryRun } from '@agentic-sdlc-kit/core';
import type { OnboardReport } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const HELP = `Usage: kit onboard [path] --dry-run [--json]

  --dry-run   Report the standards this repository already declares. Writes nothing.
  --json      Emit the onboarding report as JSON.

Without --dry-run this command is refused: writing proposed rules and a
baseline is not implemented yet.
`;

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
    'Notes:',
    ...(report.notes.length > 0 ? renderNotes(report) : ['  none']),
    '',
    `Files written: ${report.filesWritten}`,
    '',
  ].join('\n');
}

export const onboardCommand: Command = {
  name: 'onboard',
  summary: 'Report the standards a repository already declares (dry run only).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(HELP);
      return { exitCode: 0 };
    }
    if (!ctx.argv.includes('--dry-run')) {
      const message = 'kit onboard: only --dry-run is available; writing proposed rules is not implemented yet';
      ctx.stderr(`${message}\n`);
      return { exitCode: 2, message };
    }
    const target = path.resolve(ctx.cwd, ctx.argv.find((a) => !a.startsWith('-')) ?? '.');
    const result = await runOnboardDryRun(target);
    if (!result.ok) {
      ctx.stderr(`kit onboard: ${result.error.message}\n`);
      return { exitCode: 1, message: result.error.message };
    }
    ctx.stdout(
      ctx.argv.includes('--json')
        ? `${JSON.stringify(result.value, null, 2)}\n`
        : renderOnboardReport(result.value),
    );
    return { exitCode: 0 };
  },
};
