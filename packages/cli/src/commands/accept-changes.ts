// packages/cli/src/commands/accept-changes.ts
//
// `kit accept-changes <feature-id> [--preview] [--json]`.
//
// The human decision behind a change to a started feature's plan (PORT-1, ADR-0033, and B-01).
// `kit feature <id> start` hash-locks the plan's acceptance criteria and pins the plan, spec and
// profile; from that moment every phase, strength and finalize gate refuses a change to any of
// them. When a change is deliberate, THIS command accepts it: it re-locks the criteria and re-pins
// the control artifacts in one human decision. It is human-only: an agent-declared invocation (via
// --host or KIT_HOST) is refused, because evidence recorded against a baseline the agent itself
// re-defined proves nothing. The kit cannot infer who is typing; it enforces the declaration
// (ADR-0021) and refuses the agent declaration.

import path from 'node:path';
import {
  acceptFeatureChanges,
  escapeControls,
  type AcceptCriteriaReport,
  type ControlPinsReport,
  type FeatureAcceptanceReport,
} from '@agentic-sdlc-kit/core';
import type { Command, CommandContext, CommandResult } from './types.js';
import { resolveDeclaredActor } from '../application/human-only.js';

/** Mirrors feature.ts: the host DECLARES itself; undeclared is human. */

// The message can quote a plan file's parse error or a declared host, and it reaches the terminal.
function fail(ctx: CommandContext, message: string): CommandResult {
  const shown = escapeControls(message);
  ctx.stderr(`kit accept-changes: ${shown}\n`);
  return { exitCode: 1, message: shown };
}

function blocked(ctx: CommandContext, message: string): CommandResult {
  return { ...fail(ctx, message), exitCode: 3 };
}

function short(hash: string | null): string {
  return hash === null ? 'n/a' : hash.slice(0, 8);
}

export const acceptChangesCommand: Command = {
  name: 'accept-changes',
  summary:
    'Human-only: accept a deliberate change to a feature\'s criteria lock and pinned plan, spec and profile (ADR-0033, B-01).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const positional = ctx.argv.filter((a) => !a.startsWith('-'));
    const featureId = positional[0];
    if (!featureId) {
      return fail(ctx, 'missing required feature identifier (e.g. FEATURE-001)');
    }

    const actor = resolveDeclaredActor(ctx.argv);
    if (actor.kind !== 'human') {
      return blocked(
        ctx,
        `HUMAN_ONLY: re-defining ${featureId}'s acceptance criteria or re-pinning its plan, spec ` +
          `and profile is a human decision (ADR-0033, B-01). This invocation is declared as agent ` +
          `host '${actor.host ?? 'unknown'}' (--host or KIT_HOST) — clear the declaration and ` +
          `run \`kit accept-changes ${featureId}\` from a human terminal.`,
      );
    }

    const preview = ctx.argv.includes('--preview');
    const res = await acceptFeatureChanges({
      projectRoot: path.resolve(ctx.cwd, '.'),
      featureId,
      actor,
      preview,
    });
    if (!res.ok) return fail(ctx, res.error.message);

    if (ctx.argv.includes('--json')) {
      ctx.stdout(JSON.stringify(jsonShape(res.value), null, 2) + '\n');
      return { exitCode: 0 };
    }
    ctx.stdout(renderText(featureId, res.value, preview));
    return { exitCode: 0 };
  },
};

/**
 * The criteria report keeps its top-level fields (the existing `--json` contract); the control-plane
 * report sits beside them. A feature with no criteria lock therefore has only `controlPlane`.
 */
function jsonShape(report: FeatureAcceptanceReport): Record<string, unknown> {
  return { ...(report.criteria ?? {}), controlPlane: report.controlPlane };
}

function renderText(featureId: string, report: FeatureAcceptanceReport, preview: boolean): string {
  const criteriaNoOp = report.criteria === null || report.criteria.noOp;
  const controlNoOp = report.controlPlane === null || report.controlPlane.noOp;
  if (criteriaNoOp && controlNoOp) {
    return `${featureId}: nothing to accept — criteria and control pins already match.\n`;
  }
  const lines: string[] = [];
  if (report.criteria !== null) lines.push(...criteriaLines(featureId, report.criteria, preview));
  if (report.controlPlane !== null) {
    lines.push(...controlLines(featureId, report.controlPlane, preview));
  }
  if (preview) lines.push(`  To accept: kit accept-changes ${featureId}`);
  return lines.join('\n') + '\n';
}

function criteriaLines(featureId: string, report: AcceptCriteriaReport, preview: boolean): string[] {
  if (report.noOp) {
    return [`Acceptance criteria for ${featureId} already match the lock (hash ${short(report.lockHash)}).`];
  }
  const lines = [
    preview
      ? `Preview — acceptance criteria drift for ${featureId} (nothing written):`
      : `Acceptance criteria re-locked for ${featureId}.`,
    ...report.report,
  ];
  if (report.anchorRepaired) {
    lines.push(
      `  Lock unchanged (hash ${short(report.lockHash)}); the journal anchor for it ` +
        `was recorded by this acceptance.`,
    );
  } else if (preview) {
    lines.push(
      `  Re-locking would move the lock hash ${short(report.previousLockHash)} -> ` +
        `${short(report.lockHash)}.`,
    );
  } else {
    lines.push(
      `  Lock hash moved ${short(report.previousLockHash)} -> ${short(report.lockHash)}; ` +
        `the human acceptance is journaled (criteria.accepted).`,
    );
  }
  return lines;
}

function controlLines(featureId: string, report: ControlPinsReport, preview: boolean): string[] {
  if (report.noOp) {
    return [`Control pins for ${featureId} already match the baseline (plan, spec, profile).`];
  }
  const moved = report.changed.join(', ');
  if (preview) {
    return [`Preview — control pins drift for ${featureId} (nothing written): ${moved}.`];
  }
  return [
    `Control pins re-pinned for ${featureId}: ${moved}.`,
    `  The human acceptance is journaled (control.accepted); the phase gates now accept the new baseline.`,
  ];
}

function formatHelp(): string {
  return [
    'Usage: kit accept-changes <feature-id> [--preview] [--json]',
    '',
    'Accept a deliberate change to a started feature. kit feature <id> start hash-locks the',
    'plan\'s acceptance criteria (ADR-0033) and pins the plan, spec and profile (B-01). Every',
    'phase and the finalize gate then refuse a change to either. This command is the human',
    'decision that accepts the change: it re-locks the criteria and re-pins the artifacts.',
    '',
    'A feature with no criteria lock (a run that predates criteria locking) still has its',
    'control pins accepted. A feature with neither a lock nor a run has nothing to accept.',
    '',
    'Human-only: an invocation declared as an agent host (--host flag or KIT_HOST)',
    'is refused (exit 3). Evidence recorded against a baseline the agent itself',
    're-defined proves nothing.',
    '',
    'Options:',
    '  --preview   Show the drift without writing anything',
    '  --json      Output the report: the criteria fields at top level, plus a',
    '              controlPlane object (null when no run has started)',
    '  --help      Show this message',
    '',
    'Exit codes:',
    '  0  accepted / preview shown / already consistent',
    '  1  nothing to accept, no plan, or the acceptance failed',
    '  3  HUMAN_ONLY: the invocation was declared as an agent host',
    '',
  ].join('\n');
}
