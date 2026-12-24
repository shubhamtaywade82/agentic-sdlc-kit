// packages/cli/src/commands/next.ts
//
// `kit next [feature-id] [--json]` — the host-driven agent protocol
// entry point (ADR-0021 §2).
//
// A Tier C host (Cursor, AGY, CI, any terminal-capable agent) drives
// the entire TDD workflow with ONE loop:
//
//     while true:
//       action = kit next --json
//       if action.requiredAction == 'run.completed': stop
//       act on action.nextInvocation (write test / implement / refactor)
//       run action.nextInvocation
//
// The payload is bounded and machine-readable; the evidence gate, not
// this command, decides what advances. With no feature id, the command
// resolves the single active run; ambiguity is a blocked exit, never a
// guess.

import path from 'node:path';
import {
  computeNextAction,
  escapeControls,
  escapeJsonFormatting,
  listFeatureRunStates,
  recordNextOffer,
} from '@agentic-sdlc-kit/core';
import { ECONOMY_MODE_INSTRUCTIONS, type NextAction } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

// A message can quote repository files (a corrupted run state's parse error quotes its text), and
// agents act on this output: it is escaped for stderr and for the result the entry point prints.
function fail(ctx: CommandContext, message: string): CommandResult {
  const shown = escapeControls(message);
  ctx.stderr(`kit next: ${shown}\n`);
  return { exitCode: 1, message: shown };
}

function blocked(ctx: CommandContext, message: string): CommandResult {
  const shown = escapeControls(message);
  ctx.stderr(`kit next: ${shown}\n`);
  return { exitCode: 3, message: shown };
}

export const nextCommand: Command = {
  name: 'next',
  summary:
    'Show the next action for the active feature run (host-driven agent protocol, ADR-0021).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const isJson = ctx.argv.includes('--json');
    const modeIdx = ctx.argv.indexOf('--mode');
    const rawMode = modeIdx !== -1 ? ctx.argv[modeIdx + 1] : undefined;
    const mode = rawMode === 'review' || rawMode === 'feature' ? rawMode : undefined;
    const positional = ctx.argv.filter(
      (a, i) => !a.startsWith('-') && (modeIdx === -1 || i !== modeIdx + 1),
    );
    const root = path.resolve(ctx.cwd, '.');

    let featureId = positional[0];
    if (!featureId) {
      const runs = await listFeatureRunStates(root);
      const single = runs[0];
      if (single === undefined) {
        return blocked(
          ctx,
          'no active feature runs — start one with `kit feature <feature-id> start`',
        );
      }
      if (runs.length > 1) {
        const ids = runs.map((r) => r.featureId).join(', ');
        return blocked(
          ctx,
          `multiple active feature runs (${ids}) — specify one: \`kit next <feature-id>\``,
        );
      }
      featureId = single.featureId;
    }

    const res = await computeNextAction({
      projectRoot: root,
      featureId,
      ...(mode ? { mode } : {}),
    });
    if (!res.ok) return fail(ctx, res.error.message);
    const action = res.value;
    // Trace only: a failed record must not block the protocol answer.
    await recordNextOffer(root, action);

    if (isJson) {
      ctx.stdout(formatNextJson(action));
      return { exitCode: 0 };
    }
    ctx.stdout(formatNextHuman(action));
    return { exitCode: 0 };
  },
};

// Every line is spelled out: the phase, task and questions come from repository files.
export function formatNextHuman(action: NextAction): string {
  const lines: string[] = [
    `${action.featureId} (${action.status}): ${
      action.taskId ? `${action.taskId} ${action.phase}` : action.requiredAction
    }`,
    `Next: ${action.nextInvocation}`,
  ];
  if (action.verificationCommand.length > 0) {
    lines.push(`Verify with: ${action.verificationCommand.join(' ')}`);
  }
  if (action.blockingQuestions.length > 0) {
    lines.push('Waiting on a human:');
    for (const q of action.blockingQuestions) lines.push(`  - ${q}`);
  }
  if (action.advisoryLessons.length > 0) {
    lines.push('Advisory lessons (advice only, never authority):');
    for (const lesson of action.advisoryLessons) lines.push(`  - ${lesson.summary}`);
  }
  // PORT-4: budget ceilings ride with the answer; economy text at 70%/90%.
  if (action.budget) {
    const b = action.budget;
    lines.push(
      `Budget: ${b.elapsedMinutes}/${b.runMinutes} min used (${Math.round(b.usedRatio * 100)}%), ` +
        `phase attempts ${b.phaseAttempts}/${b.phaseMaxAttempts}`,
    );
    if (b.economy === 'economy') lines.push(ECONOMY_MODE_INSTRUCTIONS.economy);
    if (b.economy === 'final') lines.push(ECONOMY_MODE_INSTRUCTIONS.final);
  }
  return lines.map(escapeControls).join('\n') + '\n';
}

// JSON.stringify spells out C0 only; the C1, format and line-separator characters it leaves raw would reach a terminal.
export function formatNextJson(action: NextAction): string {
  return escapeJsonFormatting(JSON.stringify(action, null, 2)) + '\n';
}

function formatHelp(): string {
  return [
    'Usage: kit next [feature-id] [--json]',
    '',
    'Show the next action for the active feature run — the host-driven agent',
    'protocol entry point (ADR-0021). Tier C hosts (Cursor, AGY, CI) loop:',
    'kit next --json, act, run nextInvocation, repeat.',
    '',
    'With no feature id: uses the single active run; zero or multiple active',
    'runs are a blocked exit (3), never a guess.',
    '',
    'Options:',
    '  --json   output the machine-readable NextAction payload',
    '  --help   Show this message',
    '',
    'Exit codes:',
    '  0  action resolved',
    '  1  error (corrupt state, diverged plan)',
    '  3  blocked: no active run, or multiple runs without a feature id',
    '',
  ].join('\n');
}
