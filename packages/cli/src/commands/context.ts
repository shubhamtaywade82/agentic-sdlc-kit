// packages/cli/src/commands/context.ts
//
// `kit context [--files a,b] [--stack s,t] [--json]` (platform roadmap Phase 3).
// Read-only. Prints the task-scoped project context that agentic-mods and other
// hosts consume. Without --files it reports the project but no task-scoped rules.
//
// `kit context --session` (PORT-12, ADR-0035) is a different scope on the
// same noun: the SESSION-START brief — active feature runs with their next
// invocations, blocking questions, recovery feedback and advisory lessons,
// the last verification, and the stop-gate record. The classic Claude Code
// SessionStart hook (plugins/session-brief) runs exactly this: on that
// event, plain stdout becomes model context, so the first prompt of a
// session already knows what the kit knows.

import path from 'node:path';
import {
  cardFreshness,
  composeContextPack,
  composeSessionBrief,
  escapeControls,
  listModuleCards,
  projectContext,
  renderContextPack,
  renderSessionBrief,
} from '@agentic-sdlc-kit/core';
import type { ProjectContext } from '@agentic-sdlc-kit/contracts';
import { ProjectContextSchema } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';
import { constitutionAdapters } from '../application/rule-adapters/index.js';

// The error quotes the text of the file it failed on, and this output reaches a terminal and an agent.
function fail(ctx: CommandContext, message: string): CommandResult {
  const shown = escapeControls(message);
  ctx.stderr(`kit context: ${shown}\n`);
  return { exitCode: 1, message: shown };
}

function flagList(argv: readonly string[], name: string): string[] | undefined {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  return (argv[i + 1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function renderContext(c: ProjectContext): string {
  const gate = c.constitution.gate ?? 'not evaluated';
  const verification = c.verification ? `${c.verification.status} (${c.verification.runId})` : 'none recorded';
  const lines = [
    `Project:       ${c.project.name}`,
    `Stacks:        ${c.project.stacks.join(', ') || 'none declared'}`,
    `Constitution:  ${c.constitution.present ? `${c.constitution.ruleCount} rule(s)` : 'absent'}, required: ${c.constitution.required}, gate: ${gate}`,
    `Last verify:   ${verification}`,
    `Files:         ${c.files.length > 0 ? c.files.join(', ') : 'none given'}`,
    '',
    `Applicable rules (${c.rules.length}):`,
    ...c.rules.map((r) => `  - ${r.id} [${r.mode}] ${r.statement}`),
    `Patterns: ${c.patterns.length}   Decision records: ${c.decisions.length}`,
  ];
  for (const note of c.notes) lines.push(`note: ${note}`);
  return `${lines.map(escapeControls).join('\n')}\n`;
}

export const contextCommand: Command = {
  name: 'context',
  summary: 'Show project context for the given files, or the session-start brief (--session).',
  async run(ctx: CommandContext): Promise<CommandResult> {
    if (ctx.argv.includes('--help') || ctx.argv.includes('-h')) {
      ctx.stdout(
        [
          'Usage: kit context [--files a,b] [--stack s,t] [--json]',
          '       kit context --session [--json]',
          '       kit context --pack <task-id> --feature <id> [--json]',
          '       kit context --cards [--json]',
          '',
          'Default: task-scoped project context for the given files (read-only).',
          '--session: the session-start brief (PORT-12) — active feature runs',
          '  with their next invocations, blocking questions, recovery feedback,',
          '  advisory lessons, the last verification, and the stop-gate record.',
          '  Bounded, advisory, and fail-soft: unreadable sections degrade to notes.',
          '--pack: the delegate briefing (PORT-8) — the acceptance criteria',
          '  of one task, its likely files, and module cards with their freshness',
          '  verdicts ([STALE] cards ride along, marked — never hidden).',
          '--cards: the module card store with fresh/stale verdicts per card.',
        ].join('\n') + '\n',
      );
      return { exitCode: 0 };
    }

    // Cards mode (PORT-8): the module card store with honest verdicts.
    if (ctx.argv.includes('--cards')) {
      const cards = await listModuleCards(path.resolve(ctx.cwd));
      if (!cards.ok) return fail(ctx, cards.error.message);
      const isJson = ctx.argv.includes('--json');
      if (isJson) {
        ctx.stdout(`${JSON.stringify(cards.value, null, 2)}\n`);
        return { exitCode: 0 };
      }
      if (cards.value.length === 0) {
        ctx.stdout('no module cards recorded (write cards as JSON under .ai-kit/state/context-pack/cards/)\n');
        return { exitCode: 0 };
      }
      const withVerdicts = await Promise.all(
        cards.value.map(async (card) => ({ card, packed: await cardFreshness(path.resolve(ctx.cwd), card) })),
      );
      for (const { packed } of withVerdicts) {
        const mark = packed.freshness === 'fresh' ? 'fresh' : `[${packed.freshness.toUpperCase()}]`;
        const header = `${mark.padEnd(16)} ${packed.module}  (${packed.files.length} files, written ${packed.writtenAt})`;
        ctx.stdout(`${escapeControls(header)}\n`);
        if (packed.changedFiles.length > 0) {
          const changed = `                 changed: ${packed.changedFiles.slice(0, 5).join(', ')}`;
          ctx.stdout(`${escapeControls(changed)}\n`);
        }
      }
      return { exitCode: 0 };
    }

    // Pack mode (PORT-8): the delegate briefing for one task.
    const packFlag = ctx.argv.indexOf('--pack');
    if (packFlag >= 0) {
      const taskId = ctx.argv[packFlag + 1];
      if (taskId === undefined || taskId.startsWith('-')) {
        ctx.stderr('kit context: --pack needs a task id\n');
        return { exitCode: 2, message: '--pack needs a task id' };
      }
      const fIdx = ctx.argv.indexOf('--feature');
      const featureId = fIdx >= 0 ? ctx.argv[fIdx + 1] : undefined;
      if (featureId === undefined || featureId.startsWith('-')) {
        ctx.stderr('kit context: --pack needs --feature <feature-id>\n');
        return { exitCode: 2, message: '--pack needs --feature <id>' };
      }
      const res = await composeContextPack({
        projectRoot: path.resolve(ctx.cwd),
        featureId,
        taskId,
      });
      if (!res.ok) return fail(ctx, res.error.message);
      const isJson = ctx.argv.includes('--json');
      ctx.stdout(isJson ? `${JSON.stringify(res.value, null, 2)}\n` : `${renderContextPack(res.value)}\n`);
      return { exitCode: 0 };
    }

    // Session mode (PORT-12): a different scope on the same noun. The
    // brief is read-only and advisory; failure degrades to notes, so a
    // session start is never blocked by state problems.
    if (ctx.argv.includes('--session')) {
      const res = await composeSessionBrief(path.resolve(ctx.cwd));
      if (!res.ok) return fail(ctx, res.error.message);
      const isJson = ctx.argv.includes('--json');
      ctx.stdout(
        isJson ? `${JSON.stringify(res.value, null, 2)}\n` : `${renderSessionBrief(res.value)}\n`,
      );
      return { exitCode: 0 };
    }

    const result = await projectContext(path.resolve(ctx.cwd), {
      files: flagList(ctx.argv, '--files'),
      stacks: flagList(ctx.argv, '--stack'),
      adapters: constitutionAdapters(),
    });
    if (!result.ok) return fail(ctx, result.error.message);
    const payload = ProjectContextSchema.parse(result.value);
    ctx.stdout(ctx.argv.includes('--json') ? `${JSON.stringify(payload, null, 2)}\n` : renderContext(payload));
    return { exitCode: 0 };
  },
};
